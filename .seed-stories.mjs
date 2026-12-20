/**
 * Seeds four accounts and their cars (Aug 2026):
 *  - lena/marcus/jade/ryo @drvn.test with cars (red TTS 8S, Isle of Man
 *    Green G80 M4, Arctic White C8 Z06, R34 GT-R)
 *  - a second car for marisol (Brooklyn Grey G80 M4)
 *
 * It was written to show the build-update composer and also seeded posts on
 * these and three existing accounts. Posting was removed in December 2026,
 * so the posts are gone from it; the name is kept because other notes point
 * at it.
 *
 * Usage: node .seed-stories.mjs <manifest.json>   (image key -> local jpg)
 * Anon-key sign-in (RLS-clean); idempotent by car slug.
 * Password for all: $DRVN_SEED_PASSWORD. NOT e2e-prefixed (survives sweeps).
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync("./.env.local", "utf8").split("\n")
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")]; })
);
const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const images = JSON.parse(readFileSync(process.argv[2], "utf8"));
// The seeded accounts' shared test password — never committed. Set it in
// the shell or .env.local (the same value across the three seed scripts).
const PASSWORD = process.env.DRVN_SEED_PASSWORD ?? env.DRVN_SEED_PASSWORD;
if (!PASSWORD) {
  throw new Error("Set DRVN_SEED_PASSWORD (shell or .env.local) to the seeded accounts' test password.");
}

/** People to ensure. `avatar` optional (existing accounts keep theirs). */
const PEOPLE = [
  {
    email: "lena@drvn.test", username: "lena_tts", display_name: "Lena Park",
    headline: "MQB gang. The TTS punches way above its badge.",
    bio: "Product designer by day. One red TTS, one torque wrench, zero regrets. Documenting every stage of the build here.",
    location: "Portland, OR", avatar: "lena-avatar",
    cars: [{
      slug: "scarlet-tts", make: "Audi", model: "TTS", year: 2022,
      color: "Tango Red", tags: ["audi", "tts", "mqb", "quattro"],
      about: "2022 TTS coupé, Tango Red. Daily driven and slowly staged — intake and tune in, suspension next. MQB parts bin is a blessing and a curse.",
      cover: "tts-cover",
    }],
  },
  {
    email: "marcus@drvn.test", username: "marcus_g80", display_name: "Marcus Reid",
    headline: "G80 M4 Comp. Isle of Man Green or nothing.",
    bio: "Atlanta. Washes it more than he drives it (false). The grille grew on me, the torque grew on me faster.",
    location: "Atlanta, GA", avatar: "marcus-avatar",
    cars: [{
      slug: "gruene-g80-m4", make: "BMW", model: "M4 Competition", year: 2021,
      color: "Isle of Man Green", tags: ["bmw", "m4", "g80", "s58"],
      about: "2021 M4 Competition in Isle of Man Green. S58 is an all-timer. Wheels and stance sorted; charge pipes and a tune on the shelf waiting for the warranty to lapse.",
      cover: "m4-marcus-cover",
    }],
  },
  {
    email: "jade@drvn.test", username: "jade_z06", display_name: "Jade Whitfield",
    headline: "C8 Z06. Flat-plane crank enjoyer, drag strip regular.",
    bio: "Houston. The LT6 revs to 8,600 and I intend to use all of them. Strip on Sundays, cars and coffee never.",
    location: "Houston, TX", avatar: "jade-avatar",
    cars: [{
      slug: "frost-c8-z06", make: "Chevrolet", model: "Corvette Z06", year: 2023,
      color: "Arctic White", tags: ["chevrolet", "corvette", "c8", "z06", "lt6"],
      about: "2023 C8 Z06, Z07 aero, Arctic White. Bone stock and staying that way until the warranty says otherwise — the LT6 needs no help, just fuel and tires.",
      cover: "z06-cover",
    }],
  },
  {
    email: "ryo@drvn.test", username: "ryo_r34", display_name: "Ryo Tanaka",
    headline: "R34 GT-R. Winter teardown season is the best season.",
    bio: "Osaka → Los Angeles. Twenty-year plan: keep the R34 forever. Everything that comes off the car gets documented and sold to a good home.",
    location: "Los Angeles, CA", avatar: "ryo-avatar",
    cars: [{
      slug: "hagane-r34", make: "Nissan", model: "Skyline GT-R", year: 2002,
      color: "Gunmetal Grey", tags: ["nissan", "skyline", "r34", "gtr", "rb26"],
      about: "2002 R34 GT-R in Gunmetal Grey, imported 2027-legal the long way. RB26 refresh in progress — single-turbo conversion this winter, wheels off, patience on.",
      cover: "r35-cover",
    }],
  },
  // An existing account — a second car only.
  {
    email: "marisol@drvn.test", username: "apexmarisol", existing: true,
    cars: [
      {
        slug: "nimbus-g80-m4", make: "BMW", model: "M4 Competition", year: 2022,
        color: "Brooklyn Grey", tags: ["bmw", "m4", "g80", "s58"],
        about: "The modern counterpoint to Lucille. 2022 M4 Competition in Brooklyn Grey — the daily that lets the E46 stay special.",
        cover: "m4-marisol-cover",
      },
    ],
  },
];

function client() {
  return createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
}

async function uploadImage(sb, bucket, path, key) {
  const file = images[key];
  if (!file) throw new Error(`manifest missing image key: ${key}`);
  const buf = readFileSync(file);
  const { error } = await sb.storage.from(bucket).upload(path, buf, { contentType: "image/jpeg", upsert: true });
  if (error && !/already exists/i.test(error.message)) throw new Error(`upload ${bucket}/${path}: ${error.message}`);
  return sb.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

for (const person of PEOPLE) {
  const sb = client();
  let auth = await sb.auth.signInWithPassword({ email: person.email, password: PASSWORD });
  if (auth.error) {
    auth = await sb.auth.signUp({ email: person.email, password: PASSWORD });
    if (auth.error) throw new Error(`${person.email}: ${auth.error.message}`);
  }
  const userId = auth.data.user?.id;
  if (!userId) throw new Error(`${person.email}: no user id`);
  console.log(`\n== ${person.username} (${userId})`);

  if (!person.existing) {
    const avatarUrl = await uploadImage(sb, "avatars", `${userId}/seed-avatar.jpg`, person.avatar);
    const { error: profErr } = await sb.from("profiles").update({
      username: person.username, display_name: person.display_name, headline: person.headline,
      bio: person.bio, location: person.location, avatar_url: avatarUrl,
    }).eq("id", userId);
    if (profErr) throw new Error(`profile: ${profErr.message}`);
    console.log("   profile ok");
  }

  for (const car of person.cars) {
    let carId;
    const existing = await sb.from("cars").select("id").eq("slug", car.slug).maybeSingle();
    if (existing.data) {
      carId = existing.data.id;
      console.log(`   car ${car.slug} exists`);
    } else {
      if (car.existing) throw new Error(`expected existing car ${car.slug}`);
      const ins = await sb.from("cars").insert({
        owner_id: userId, slug: car.slug, make: car.make, model: car.model,
        year: car.year, color: car.color, about: car.about, tags: car.tags, is_public: true,
      }).select("id").single();
      if (ins.error) throw new Error(`car ${car.slug}: ${ins.error.message}`);
      carId = ins.data.id;
      console.log(`   car ${car.slug} created`);
    }
    if (car.cover) {
      const coverUrl = await uploadImage(sb, "car-images", `${userId}/${carId}/seed-cover.jpg`, car.cover);
      await sb.from("cars").update({ cover_image_url: coverUrl }).eq("id", carId);
      const dup = await sb.from("car_images").select("id").eq("car_id", carId).eq("url", coverUrl).maybeSingle();
      if (!dup.data) await sb.from("car_images").insert({ car_id: carId, url: coverUrl, position: 0 });
    }
  }
  await sb.auth.signOut();
}
console.log("\nDone.");

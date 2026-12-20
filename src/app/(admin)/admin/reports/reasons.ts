// A plain module, not a client one, so the reports page, drawn on the
// server, can read it too.
export const REASON_LABEL: Record<string, string> = {
  prohibited_item: "Prohibited item",
  counterfeit: "Counterfeit",
  stolen_goods: "Stolen goods",
  scam_or_fraud: "Scam or fraud",
  offensive_content: "Offensive content",
  wrong_category: "Wrong category",
  copyright: "Copyright",
  other: "Other",
};

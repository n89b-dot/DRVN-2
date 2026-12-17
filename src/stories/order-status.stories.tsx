import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { StatusChip } from "@/components/commerce";

const meta = {
  title: "Commerce/Order status",
  component: StatusChip,
} satisfies Meta<typeof StatusChip>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Paid: Story = { args: { status: "paid" } };
export const Late: Story = { args: { status: "paid", late: true } };

export const Chips: Story = {
  args: { status: "paid" },
  render: () => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {["pending", "paid", "shipped", "delivered", "completed", "cancelled", "refunded", "disputed", "open", "accepted", "declined"].map(
        (status) => (
          <StatusChip key={status} status={status} />
        ),
      )}
    </div>
  ),
};

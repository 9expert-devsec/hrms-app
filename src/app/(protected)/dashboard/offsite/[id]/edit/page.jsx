import { requirePage } from "@/lib/rbac/guard";
import { OffsiteEditLoader } from "../../../../../../components/offsite/OffsiteForm";

export const metadata = { title: "แก้ไขคำขอทำงานนอกสถานที่" };

/**
 * Draft / returned: the original edit form (creator). A sent request: the
 * round-46 amend page (creator, HR, superadmin). OffsiteEditLoader picks the
 * mode from the request's viewer flags and draws the header.
 */
export default async function EditOffsitePage({ params }) {
  await requirePage("offsite_self");
  const { id } = await params;
  return <OffsiteEditLoader id={id} />;
}

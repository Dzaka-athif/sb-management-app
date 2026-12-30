import { DemoHistory } from "@/app/demo/_parts/Piket";
import { demoTitle } from "@/lib/demo/title";

export const generateMetadata = () => demoTitle("Riwayat pengingat", "Reminder history");

export default function Page() {
  return <DemoHistory />;
}

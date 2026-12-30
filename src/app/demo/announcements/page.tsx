import { DemoWeek } from "@/app/demo/_parts/Piket";
import { demoTitle } from "@/lib/demo/title";

export const generateMetadata = () => demoTitle("Pengingat", "Reminders");

export default function Page() {
  return <DemoWeek />;
}

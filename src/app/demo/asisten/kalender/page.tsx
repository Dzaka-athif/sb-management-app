import { DemoCalendars } from "@/app/demo/_parts/Asisten";
import { demoTitle } from "@/lib/demo/title";

export const generateMetadata = () => demoTitle("Kalender", "Calendar");

export default function Page() {
  return <DemoCalendars />;
}

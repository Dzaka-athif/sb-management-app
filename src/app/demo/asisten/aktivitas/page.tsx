import { DemoActivity } from "@/app/demo/_parts/Asisten";
import { demoTitle } from "@/lib/demo/title";

export const generateMetadata = () => demoTitle("Aktivitas", "Activity");

export default function Page() {
  return <DemoActivity />;
}

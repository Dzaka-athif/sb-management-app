import { DemoNotes } from "@/app/demo/_parts/Asisten";
import { demoTitle } from "@/lib/demo/title";

export const generateMetadata = () => demoTitle("Catatan", "Notes");

export default function Page() {
  return <DemoNotes />;
}

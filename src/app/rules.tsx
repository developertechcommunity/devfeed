import { LegalScreen } from "@/components/legal-screen";
import { RULES } from "@/lib/legal";

export default function RulesScreen() {
  return <LegalScreen title="Topluluk kuralları" sections={RULES} />;
}

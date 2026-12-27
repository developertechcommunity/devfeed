import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenHeader } from "@/components/screen-header";
import { isLegalDraft, LEGAL, type LegalSection } from "@/lib/legal";

export function LegalScreen({ title, sections }: { title: string; sections: LegalSection[] }) {
  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <ScreenHeader title={title} />
      <ScrollView className="flex-1" contentContainerClassName="gap-7 px-4 pb-12 pt-6">
        {isLegalDraft ? (
          <View className="rounded-xl border border-amber-300 px-4 py-3">
            <Text className="text-sm leading-5 text-amber-300">
              Bu metin taslak, henüz yürürlükte değil. Eksik bilgiler köşeli parantez içinde.
            </Text>
          </View>
        ) : (
          <Text className="text-sm text-zinc-500">Yürürlük tarihi: {LEGAL.effectiveDate}</Text>
        )}

        {sections.map((section) => (
          <View key={section.title} className="gap-2">
            <Text className="text-lg font-bold text-white" accessibilityRole="header">
              {section.title}
            </Text>
            {section.text ? (
              <Text className="text-[15px] leading-6 text-zinc-300">{section.text}</Text>
            ) : null}
            {section.items?.map((item) => (
              <View key={item} className="flex-row gap-2">
                <Text className="text-[15px] leading-6 text-zinc-500">•</Text>
                <Text className="flex-1 text-[15px] leading-6 text-zinc-300">{item}</Text>
              </View>
            ))}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

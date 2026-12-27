import { ScrollView, Text, View } from "react-native";

import { highlight, type TokenKind } from "@/lib/highlight";

type Props = {
  code: string;
  language?: string | null;
};

const COLORS: Record<TokenKind, string> = {
  plain: "text-zinc-200",
  comment: "text-zinc-500",
  string: "text-emerald-300",
  number: "text-amber-300",
  keyword: "text-violet-400",
  call: "text-sky-300",
};

// Kod parçası gösterimi. Dil yazılmışsa söz dizimi renkleniyor.
export function CodeBlock({ code, language }: Props) {
  return (
    <View className="mt-3 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900">
      {language ? (
        <View className="border-b border-zinc-800 px-3 py-1.5">
          <Text className="text-xs font-medium uppercase tracking-wide text-zinc-500">
            {language}
          </Text>
        </View>
      ) : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="p-3"
      >
        <Text className="font-mono text-[13px] leading-5 text-zinc-200">
          {highlight(code, language).map((token, index) => (
            <Text key={index} className={COLORS[token.kind]}>
              {token.text}
            </Text>
          ))}
        </Text>
      </ScrollView>
    </View>
  );
}

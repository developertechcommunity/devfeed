import { Link } from "expo-router";
import { useMemo } from "react";
import { Text, View } from "react-native";

import { CodeBlock } from "@/components/code-block";
import { parseMarkdown, type Span } from "@/lib/markdown";

const HEADINGS = ["text-2xl", "text-xl", "text-lg"];

// Blog yazısının metni; yazma ekranındaki önizleme de bunu kullanıyor
export function ArticleBody({ source }: { source: string }) {
  const blocks = useMemo(() => parseMarkdown(source), [source]);

  return blocks.map((block, index) => {
    switch (block.kind) {
      case "heading":
        return (
          <Text
            key={index}
            className={`mt-7 font-bold text-white ${HEADINGS[block.level - 1]}`}
            accessibilityRole="header"
          >
            <Spans spans={block.spans} />
          </Text>
        );
      case "paragraph":
        return (
          <Text key={index} selectable className="mt-4 text-[17px] leading-7 text-zinc-200">
            <Spans spans={block.spans} />
          </Text>
        );
      case "quote":
        return (
          <View key={index} className="mt-4 border-l-2 border-blue-500 pl-4">
            <Text selectable className="text-[17px] leading-7 text-zinc-400">
              <Spans spans={block.spans} />
            </Text>
          </View>
        );
      case "list":
        return (
          <View key={index} className="mt-4 gap-2">
            {block.items.map((spans, order) => (
              <View key={order} className="flex-row gap-3">
                <Text className="min-w-[16px] text-[17px] leading-7 text-zinc-500">
                  {block.start === null ? "•" : `${block.start + order}.`}
                </Text>
                <Text selectable className="flex-1 text-[17px] leading-7 text-zinc-200">
                  <Spans spans={spans} />
                </Text>
              </View>
            ))}
          </View>
        );
      case "code":
        return <CodeBlock key={index} code={block.code} language={block.language} />;
    }
  });
}

function Spans({ spans }: { spans: Span[] }) {
  return spans.map((span, index) =>
    span.href ? (
      <Link
        key={index}
        href={span.href as `https://${string}`}
        target="_blank"
        rel="noopener noreferrer"
        className="text-blue-400"
      >
        {span.text}
      </Link>
    ) : span.code ? (
      <Text key={index} className="bg-zinc-900 font-mono text-[15px] text-zinc-200">
        {span.text}
      </Text>
    ) : span.bold ? (
      <Text key={index} className="font-semibold text-white">
        {span.text}
      </Text>
    ) : (
      span.text
    )
  );
}

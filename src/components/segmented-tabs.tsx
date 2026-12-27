import { Pressable, Text, View } from "react-native";

type Props<T extends string> = {
  tabs: readonly { id: T; title: string }[];
  selected: T;
  onSelect: (id: T) => void;
};

export function SegmentedTabs<T extends string>({ tabs, selected, onSelect }: Props<T>) {
  return (
    <View className="flex-row border-b border-zinc-900">
      {tabs.map(({ id, title }) => (
        <Pressable
          key={id}
          onPress={() => onSelect(id)}
          className={`flex-1 items-center border-b-2 py-2.5 ${
            selected === id ? "border-blue-500" : "border-transparent"
          }`}
          accessibilityRole="tab"
          accessibilityState={{ selected: selected === id }}
        >
          <Text
            className={`text-sm font-semibold ${
              selected === id ? "text-white" : "text-zinc-500"
            }`}
          >
            {title}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, TextInput, View } from "react-native";

type Props = { placeholder: string; value: string; onChangeText: (text: string) => void };

export function SearchField({ placeholder, value, onChangeText }: Props) {
  return (
    <View className="mx-4 my-3 flex-row items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3">
      <Ionicons name="search-outline" size={18} color="#878791" />
      <TextInput
        className="flex-1 py-3 text-base text-white"
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        placeholderTextColor="#878791"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        value={value}
        onChangeText={onChangeText}
      />
      {value ? (
        <Pressable
          onPress={() => onChangeText("")}
          hitSlop={8}
          className="tap"
          accessibilityRole="button"
          accessibilityLabel="Aramayı temizle"
        >
          <Ionicons name="close-circle" size={18} color="#878791" />
        </Pressable>
      ) : null}
    </View>
  );
}

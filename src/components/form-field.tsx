import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View, type TextInputProps } from "react-native";

// Etiketi üstünde duran giriş alanı
export function Field({
  label,
  multiline,
  children,
  ...input
}: { label: string; children?: ReactNode } & TextInputProps) {
  return (
    <View>
      <Text className="mb-2 text-sm text-zinc-400">{label}</Text>
      <TextInput
        {...input}
        multiline={multiline}
        accessibilityLabel={label}
        placeholderTextColor="#878791"
        className={`rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-4 text-base text-white ${
          multiline ? "min-h-[140px]" : ""
        }`}
      />
      {children}
    </View>
  );
}

// Form ekranlarının üstündeki Vazgeç ve Kaydet
export function FormHeader({
  onCancel,
  onSave,
  canSave,
  isSaving,
  saveLabel = "Kaydet",
}: {
  onCancel: () => void;
  onSave: () => void;
  canSave: boolean;
  isSaving: boolean;
  saveLabel?: string;
}) {
  return (
    <View className="flex-row items-center justify-between border-b border-zinc-900 px-4 py-3">
      <Pressable onPress={onCancel} hitSlop={8} className="tap" accessibilityRole="button">
        <Text className="text-base text-zinc-400">Vazgeç</Text>
      </Pressable>
      <Pressable
        onPress={onSave}
        disabled={!canSave}
        className={`rounded-full px-5 py-2 ${
          canSave ? "bg-blue-600 active:bg-blue-700" : "bg-zinc-800"
        }`}
        accessibilityRole="button"
      >
        {isSaving ? (
          <ActivityIndicator size="small" color="#fff" />
        ) : (
          <Text className="font-semibold text-white">{saveLabel}</Text>
        )}
      </Pressable>
    </View>
  );
}

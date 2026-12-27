import { createContext, use, type ReactNode } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

// Alanların klavyedeki "Git" ya da Enter tuşuyla formu göndermesi için
const SubmitContext = createContext<() => void>(() => {});

// Giriş, kayıt, şifre sıfırlama ve e-posta onayı ekranlarının ortak iskeleti
export function AuthForm({
  title,
  hint,
  error,
  info,
  submitLabel,
  canSubmit,
  isPending,
  onSubmit,
  children,
  footer,
  pageFooter,
}: {
  title: string;
  hint: string;
  error?: string;
  info?: string;
  submitLabel: string;
  canSubmit: boolean;
  isPending: boolean;
  onSubmit: () => void;
  children: ReactNode;
  footer: ReactNode;
  // Sayfanın en altında duran bağlantılar
  pageFooter?: ReactNode;
}) {
  const enabled = canSubmit && !isPending;

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <KeyboardAvoidingView
        behavior="padding"
        className="flex-1"
      >
        {/* Küçük ekranda klavye açılınca düğme altta kalmasın, kaydırılabilsin */}
        <ScrollView
          contentContainerClassName="grow px-6 pt-8"
          keyboardShouldPersistTaps="handled"
        >
          <View className="grow justify-center pb-8">
            <Text className="text-3xl font-bold text-white">{title}</Text>
            <Text className="mb-8 mt-2 text-base leading-6 text-zinc-400">{hint}</Text>

            <View className="gap-3">
              <SubmitContext value={() => enabled && onSubmit()}>{children}</SubmitContext>
            </View>

            {error ? <Text className="mt-3 text-sm text-red-400">{error}</Text> : null}
            {info ? <Text className="mt-3 text-sm text-emerald-400">{info}</Text> : null}

            <Pressable
              onPress={onSubmit}
              disabled={!enabled}
              className={`mt-6 items-center rounded-xl py-4 ${
                enabled ? "bg-blue-600 active:bg-blue-700" : "bg-zinc-800"
              }`}
              accessibilityRole="button"
            >
              {isPending ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text className="text-base font-semibold text-white">{submitLabel}</Text>
              )}
            </Pressable>

            <View className="mt-6 items-center gap-4">{footer}</View>
          </View>
          {pageFooter}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function AuthField(props: TextInputProps) {
  const submit = use(SubmitContext);

  return (
    <TextInput
      {...props}
      returnKeyType="go"
      onSubmitEditing={submit}
      className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-4 text-base text-white"
      placeholderTextColor="#878791"
      autoCapitalize="none"
      autoCorrect={false}
      accessibilityLabel={props.placeholder}
    />
  );
}

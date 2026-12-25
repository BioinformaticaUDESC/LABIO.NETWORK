import Ionicons from '@expo/vector-icons/Ionicons';
import { Href, router } from 'expo-router';
import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { LabioBrand } from '@/components/labio/LabioBrand';

const NAVY = '#08245C';
const TEAL = '#08A69C';
const MUTED = '#64718A';
const BORDER = '#D9DEE6';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  function entrar() {
    router.replace('/jobs' as Href);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            style={styles.back}
            onPress={() => {
              if (router.canGoBack()) router.back();
            }}
          >
            <Ionicons name="chevron-back" size={38} color={NAVY} />
          </Pressable>

          <View style={styles.brand}>
            <LabioBrand mode="stacked" />
          </View>

          <Text style={styles.title}>Entrar</Text>

          <View style={styles.inputBox}>
            <Ionicons name="mail-outline" size={27} color={NAVY} />

            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="E-mail"
              placeholderTextColor={MUTED}
              keyboardType="email-address"
              autoCapitalize="none"
              style={styles.input}
            />
          </View>

          <View style={styles.inputBox}>
            <Ionicons name="lock-closed-outline" size={27} color={NAVY} />

            <TextInput
              value={senha}
              onChangeText={setSenha}
              placeholder="Senha"
              placeholderTextColor={MUTED}
              secureTextEntry={!showPassword}
              style={styles.input}
            />

            <Pressable onPress={() => setShowPassword(!showPassword)}>
              <Ionicons
                name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                size={30}
                color={NAVY}
              />
            </Pressable>
          </View>

          <Pressable>
            <Text style={styles.forgot}>Esqueci minha senha</Text>
          </Pressable>

          <Pressable style={styles.mainButton} onPress={entrar}>
            <Text style={styles.mainButtonText}>ENTRAR</Text>
          </Pressable>

          <View style={styles.divider}>
            <View style={styles.line} />
            <Text style={styles.ou}>ou</Text>
            <View style={styles.line} />
          </View>

          <Pressable style={styles.googleButton}>
            <Text style={styles.googleG}>G</Text>
            <Text style={styles.googleText}>Entrar com Google</Text>
          </Pressable>

          <View style={styles.signupRow}>
            <Text style={styles.signupText}>Não tem uma conta? </Text>

            <Pressable onPress={() => router.push('/cadastro' as Href)}>
              <Text style={styles.signupLink}>Cadastre-se</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },

  content: {
    paddingHorizontal: 30,
    paddingBottom: 40,
  },

  back: {
    marginTop: 10,
    alignSelf: 'flex-start',
  },

  brand: {
    marginTop: 25,
    marginBottom: 54,
  },

  title: {
    color: NAVY,
    fontSize: 27,
    fontWeight: '800',
    marginBottom: 23,
  },

  inputBox: {
    minHeight: 76,
    borderWidth: 1.5,
    borderColor: BORDER,
    borderRadius: 16,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    backgroundColor: '#FFFFFF',
  },

  input: {
    flex: 1,
    marginLeft: 18,
    fontSize: 19,
    color: NAVY,
  },

  forgot: {
    color: TEAL,
    fontSize: 17,
    fontWeight: '700',
    marginTop: 5,
    marginBottom: 29,
  },

  mainButton: {
    height: 70,
    backgroundColor: TEAL,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
  },

  mainButtonText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
  },

  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 28,
  },

  line: {
    flex: 1,
    height: 1,
    backgroundColor: '#DADDE3',
  },

  ou: {
    marginHorizontal: 22,
    color: NAVY,
    fontWeight: '700',
    fontSize: 17,
  },

  googleButton: {
    height: 68,
    borderWidth: 1.5,
    borderColor: BORDER,
    borderRadius: 15,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },

  googleG: {
    color: '#4285F4',
    fontSize: 28,
    fontWeight: '900',
    marginRight: 18,
  },

  googleText: {
    color: NAVY,
    fontWeight: '700',
    fontSize: 18,
  },

  signupRow: {
    marginTop: 59,
    flexDirection: 'row',
    justifyContent: 'center',
  },

  signupText: {
    color: NAVY,
    fontSize: 17,
    fontWeight: '600',
  },

  signupLink: {
    color: TEAL,
    fontSize: 17,
    fontWeight: '700',
  },
});

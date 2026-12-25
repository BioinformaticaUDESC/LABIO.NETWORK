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

export default function CadastroScreen() {
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [showSenha, setShowSenha] = useState(false);
  const [showConfirmar, setShowConfirmar] = useState(false);
  const [aceito, setAceito] = useState(false);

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
          <Pressable style={styles.back} onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={38} color={NAVY} />
          </Pressable>

          <View style={styles.brand}>
            <LabioBrand mode="stacked" />
          </View>

          <Text style={styles.title}>Criar conta</Text>

          <Field
            icon="person-outline"
            placeholder="Nome completo"
            value={nome}
            onChangeText={setNome}
          />

          <Field
            icon="mail-outline"
            placeholder="E-mail"
            value={email}
            onChangeText={setEmail}
          />

          <PasswordField
            placeholder="Senha"
            value={senha}
            onChangeText={setSenha}
            visible={showSenha}
            setVisible={setShowSenha}
          />

          <PasswordField
            placeholder="Confirmar senha"
            value={confirmar}
            onChangeText={setConfirmar}
            visible={showConfirmar}
            setVisible={setShowConfirmar}
          />

          <Pressable style={styles.termsRow} onPress={() => setAceito(!aceito)}>
            <View style={[styles.checkbox, aceito && styles.checkboxActive]}>
              {aceito && <Ionicons name="checkmark" size={19} color="#FFFFFF" />}
            </View>

            <Text style={styles.terms}>
              Li e aceito os <Text style={styles.link}>Termos de Uso</Text>
              {'\n'}e a <Text style={styles.link}>Política de Privacidade</Text>
            </Text>
          </Pressable>

          <Pressable
            style={[styles.button, !aceito && styles.buttonDisabled]}
            disabled={!aceito}
            onPress={() => router.replace('/jobs' as Href)}
          >
            <Text style={styles.buttonText}>CADASTRAR</Text>
          </Pressable>

          <View style={styles.loginRow}>
            <Text style={styles.loginText}>Já tem uma conta? </Text>

            <Pressable onPress={() => router.replace('/login' as Href)}>
              <Text style={styles.loginLink}>Entrar</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({
  icon,
  placeholder,
  value,
  onChangeText,
}: {
  icon: any;
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
}) {
  return (
    <View style={styles.inputBox}>
      <Ionicons name={icon} size={27} color={NAVY} />

      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={MUTED}
        style={styles.input}
      />
    </View>
  );
}

function PasswordField({
  placeholder,
  value,
  onChangeText,
  visible,
  setVisible,
}: {
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
  visible: boolean;
  setVisible: (v: boolean) => void;
}) {
  return (
    <View style={styles.inputBox}>
      <Ionicons name="lock-closed-outline" size={27} color={NAVY} />

      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={MUTED}
        secureTextEntry={!visible}
        style={styles.input}
      />

      <Pressable onPress={() => setVisible(!visible)}>
        <Ionicons
          name={visible ? 'eye-off-outline' : 'eye-outline'}
          size={29}
          color={NAVY}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },

  content: {
    paddingHorizontal: 22,
    paddingBottom: 40,
  },

  back: {
    marginTop: 10,
    alignSelf: 'flex-start',
  },

  brand: {
    marginTop: 4,
    marginBottom: 45,
    transform: [{ scale: 0.88 }],
  },

  title: {
    color: NAVY,
    fontSize: 28,
    fontWeight: '800',
    marginBottom: 22,
  },

  inputBox: {
    minHeight: 72,
    borderWidth: 1.5,
    borderColor: BORDER,
    borderRadius: 15,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 13,
    backgroundColor: '#FFFFFF',
  },

  input: {
    flex: 1,
    marginLeft: 18,
    fontSize: 18,
    color: NAVY,
  },

  termsRow: {
    flexDirection: 'row',
    marginTop: 15,
    marginBottom: 30,
    alignItems: 'flex-start',
  },

  checkbox: {
    width: 27,
    height: 27,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: NAVY,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
    marginTop: 1,
  },

  checkboxActive: {
    backgroundColor: TEAL,
    borderColor: TEAL,
  },

  terms: {
    color: NAVY,
    fontSize: 16,
    lineHeight: 25,
    fontWeight: '600',
  },

  link: {
    color: TEAL,
    fontWeight: '700',
  },

  button: {
    height: 70,
    backgroundColor: TEAL,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
  },

  buttonDisabled: {
    opacity: 0.5,
  },

  buttonText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
  },

  loginRow: {
    marginTop: 45,
    flexDirection: 'row',
    justifyContent: 'center',
  },

  loginText: {
    color: NAVY,
    fontSize: 17,
    fontWeight: '600',
  },

  loginLink: {
    color: TEAL,
    fontSize: 17,
    fontWeight: '700',
  },
});

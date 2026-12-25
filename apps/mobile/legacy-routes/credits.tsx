import { SafeAreaView, StyleSheet, Text } from 'react-native';

export default function Screen() {
  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.text}>LABIO Mobile</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },

  text: {
    color: '#08245C',
    fontSize: 28,
    fontWeight: '800',
  },
});

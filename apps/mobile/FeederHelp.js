import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import topics from '@ikan/shared/faq.json';

const endpoint = process.env.EXPO_PUBLIC_HELP_URL;
const copy = {
  en: ['Feeder help','Field guide · available offline','AskKina','Describe your feeder question','Find an answer','Searching…','No matching guide yet. Ask the farm technician.','Online search is unavailable. Choose a guide below.','Only your question is sent to ILMU. Leave out names and passwords.'],
  ms: ['Bantuan penabur','Panduan lapangan · tersedia di luar talian','AskKina','Tulis soalan tentang penabur','Cari jawapan','Mencari…','Tiada panduan yang sepadan. Tanya juruteknik ladang.','Carian dalam talian tidak tersedia. Pilih panduan di bawah.','Hanya soalan anda dihantar ke ILMU. Jangan sertakan nama atau kata laluan.']
};

export default function FeederHelp() {
  const [lang, setLang] = useState('en');
  const [question, setQuestion] = useState('');
  const [opened, setOpened] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const words = copy[lang];
  const match = topics.find(t => t.id === result);
  async function ask() {
    if (!endpoint || busy || !question.trim()) return;
    setBusy(true);
    setResult(null);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(endpoint, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({question:question.trim()}), signal:controller.signal});
      if (!response.ok) throw new Error('Unavailable');
      const { topic } = await response.json();
      setResult(topics.some(t => t.id === topic) ? topic : 'none');
    } catch {
      setResult('unavailable');
    } finally {
      clearTimeout(timeout);
      setBusy(false);
    }
  }
  return <KeyboardAvoidingView style={s.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      <Pressable accessibilityRole="button" style={s.language} onPress={() => setLang(lang === 'en' ? 'ms' : 'en')}><Text>{lang === 'en' ? 'Bahasa Melayu' : 'English'}</Text></Pressable>
      <Text accessibilityRole="header" style={s.title}>{words[0]}</Text>
      <Text style={s.subtitle}>{words[1]}</Text>
      {topics.map(t => <View key={t.id} style={s.card}><Pressable accessibilityRole="button" accessibilityState={{expanded:opened === t.id}} onPress={() => setOpened(opened === t.id ? null : t.id)}><Text style={s.label}>{t[lang].q}</Text></Pressable>{opened === t.id && <Text style={s.answer}>{t[lang].a}</Text>}</View>)}
      {endpoint && <View style={s.card}><Text style={s.label}>{words[2]}</Text><Text style={s.answer}>{words[8]}</Text>
        <TextInput style={s.input} accessibilityLabel={words[3]} placeholder={words[3]} maxLength={400} editable={!busy} value={question} onChangeText={v => {setQuestion(v); setResult(null);}} />
        <Pressable accessibilityRole="button" disabled={busy || !question.trim()} onPress={ask} style={s.button}><Text style={{color:'white'}}>{words[busy ? 5 : 4]}</Text></Pressable>
        {result && <Text accessibilityLiveRegion="polite" style={s.answer}>{match ? match[lang].a : words[result === 'none' ? 6 : 7]}</Text>}
      </View>}
    </ScrollView></KeyboardAvoidingView>;
}
const s = StyleSheet.create({
  page:{flex:1,backgroundColor:'#F5F7FA'},content:{paddingHorizontal:20,paddingTop:16,paddingBottom:48},
  language:{alignSelf:'flex-end',padding:10},title:{fontSize:32,fontWeight:'700',color:'#103459'},subtitle:{color:'#325873',marginVertical:12},
  card:{padding:16,backgroundColor:'white',borderRadius:12,marginBottom:10},label:{fontSize:17,fontWeight:'600',color:'#12436A'},
  answer:{marginTop:10,fontSize:16,lineHeight:23,color:'#293B49'},input:{marginVertical:12,padding:12,borderWidth:1,borderRadius:8,borderColor:'#8B9EAD'},
  button:{backgroundColor:'#0D47A1',padding:13,borderRadius:8,alignItems:'center'}
});

import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

// AskKina chat backend (FastAPI). The old Node help-server answered with a
// FAQ topic id only; the new backend returns { reply, widget, citations,
// metadata } and drives two-lane orchestration. Set EXPO_PUBLIC_HELP_URL to
// http://<lan-ip>:8787/api/chat during development.
const endpoint = process.env.EXPO_PUBLIC_HELP_URL;
const kinaAvatar = require('./assets/askkina.jpeg');

const copy = {
  en: [
    'AskKina',
    'Workplace assistant · online',
    'Hi! Ask me anything about the feeder app, IT, HR or bookings. Try a quick prompt below.',
    'Message AskKina…',
    'How do I connect the bluetooth?',
    "My VPN isn't working",
    'Submit an IT ticket',
    'AskKina is unreachable. Check that the backend is running.',
    'Retry',
    'Debug',
    'Close',
    'Sources retrieved',
    'Session',
    'Model',
    'Route',
    'Latency',
    'Active form',
    'none',
    'Recent history',
    'Architecture drawer',
  ],
  ms: [
    'AskKina',
    'Pembantu tempat kerja · dalam talian',
    'Hai! Tanya saya apa-apa tentang app penabur, IT, HR atau tempahan.',
    'Mesej kepada AskKina…',
    'Bagaimana saya sambungkan bluetooth?',
    'VPN saya tidak berfungsi',
    'Hantar tiket IT',
    'AskKina tidak dapat dihubungi. Pastikan backend berjalan.',
    'Cuba semula',
    'Debug',
    'Tutup',
    'Sumber ditemui',
    'Sesi',
    'Model',
    'Laluan',
    'Pendant',
    'Borang aktif',
    'tiada',
    'Sejarah terkini',
    'Laci seni bina',
  ],
};

const QUICK_PROMPTS = ['How do I connect the bluetooth?', "My VPN isn't working", 'Submit an IT ticket'];

function Field({ field, value, onChange, error }) {
  const inputStyle = error ? styles.fieldError : styles.fieldInput;
  if (field.type === 'dropdown') {
    return (
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>
          {field.label}
          {field.required ? ' *' : ''}
        </Text>
        <View style={styles.dropdownWrap}>
          {field.options.map((option) => (
            <Pressable
              key={option}
              style={[styles.option, value === option && styles.optionActive]}
              onPress={() => onChange(option)}
            >
              <Text style={[styles.optionText, value === option && styles.optionTextActive]}>{option}</Text>
            </Pressable>
          ))}
        </View>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </View>
    );
  }
  const many = field.type === 'textarea';
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>
        {field.label}
        {field.required ? ' *' : ''}
      </Text>
      <TextInput
        style={[inputStyle, many && styles.fieldTextarea]}
        value={value ?? ''}
        placeholder={field.placeholder}
        placeholderTextColor="#9aa5b1"
        multiline={many}
        onChangeText={onChange}
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

// --- widget renderer --------------------------------------------------------

function FormWidget({ widget, values, onValue, onSubmit, submitting }) {
  return (
    <View style={styles.widget}>
      <Text style={styles.widgetTitle}>{widget.title}</Text>
      {widget.fields.map((field) => (
        <Field
          key={field.name}
          field={field}
          value={values[field.name]}
          error={(widget.errors || []).find((e) => e.startsWith(field.label))}
          onChange={(text) => onValue(field.name, text)}
        />
      ))}
      <Pressable style={styles.submitBtn} disabled={submitting} onPress={onSubmit}>
        {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>Submit</Text>}
      </Pressable>
    </View>
  );
}

function ConfirmationWidget({ widget }) {
  return (
    <View style={styles.widget}>
      <View style={styles.confirmBadge}>
        <Text style={styles.confirmBadgeText}>✓</Text>
      </View>
      <Text style={styles.widgetTitle}>{widget.title}</Text>
      {widget.items.map(([label, value]) => (
        <View key={label} style={styles.confirmRow}>
          <Text style={styles.confirmLabel}>{label}</Text>
          <Text style={styles.confirmValue} numberOfLines={2}>
            {value}
          </Text>
        </View>
      ))}
      {widget.footer ? <Text style={styles.confirmFooter}>{widget.footer}</Text> : null}
    </View>
  );
}

// ---------------------------------------------------------------------------

export default function FeederHelp({ embedded = false }) {
  const [lang, setLang] = useState('en');
  const [messages, setMessages] = useState(() => [
    { role: 'assistant', text: copy.en[2], meta: { route: 'welcome' } },
  ]); // {role, text, widget?, citations?, meta?}
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [formValues, setFormValues] = useState({});
  const [debug, setDebug] = useState(false);
  const [sessionMeta, setSessionMeta] = useState(null);
  const listRef = useRef(null);
  const w = copy[lang];

  // One stable session id so the backend keeps our form + history per chat.
  const sessionRef = useRef(null);
  useEffect(() => {
    if (sessionRef.current == null) {
      sessionRef.current = 'mobile-' + Math.random().toString(36).slice(2, 10);
    }
  }, []);

  const send = async (payload) => {
    if (busy) return;
    setBusy(true);
    setMessages((prev) => [
      ...prev,
      { role: 'user', text: payload.form_submission ? 'Form submitted ✓' : payload.message },
    ]);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionRef.current, ...payload }),
      });
      if (!response.ok) throw new Error('unavailable');
      const body = await response.json();
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: body.reply,
          widget: body.widget,
          citations: body.citations,
          meta: body.metadata,
        },
      ]);
      setSessionMeta(body.metadata);
      setFormValues({});
    } catch {
      setMessages((prev) => [...prev, { role: 'assistant', text: w[8], meta: { route: 'error' } }]);
    } finally {
      setBusy(false);
    }
  };

  const sendText = (text) => {
    if (!text.trim() || busy) return;
    setDraft('');
    send({ message: text.trim() });
  };

  const submitForm = (widget) => {
    send({ message: '', form_submission: { workflow: widget.workflow, values: formValues } });
  };

  const latestForm = [...messages].reverse().find((m) => m.widget?.type === 'form');
  const showChips = messages.filter((m) => m.role === 'user').length === 0 && !busy;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      {/* ---- header (hidden when embedded inside the floating chat modal) -- */}
      {!embedded ? (
        <View style={styles.header}>
          <Image source={kinaAvatar} style={styles.avatar} />
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{w[0]}</Text>
            <Text style={styles.subtitle}>{endpoint ? w[1] : 'offline'}</Text>
          </View>
          <Pressable style={styles.langBtn} onPress={() => setLang(lang === 'en' ? 'ms' : 'en')}>
            <Text style={styles.langText}>{lang === 'en' ? 'BM' : 'EN'}</Text>
          </Pressable>
          <Pressable style={styles.debugBtn} onPress={() => setDebug(true)}>
            <Text style={styles.debugBtnText}>⌘</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.embedBar}>
          <Text style={styles.embedStatus}>{endpoint ? w[1] : 'offline'}</Text>
          <Pressable style={styles.langBtn} onPress={() => setLang(lang === 'en' ? 'ms' : 'en')}>
            <Text style={styles.langText}>{lang === 'en' ? 'BM' : 'EN'}</Text>
          </Pressable>
          <Pressable style={styles.debugBtn} onPress={() => setDebug(true)}>
            <Text style={styles.debugBtnText}>⌘</Text>
          </Pressable>
        </View>
      )}

      {/* ---- message list ------------------------------------------ */}
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(_, i) => String(i)}
        onContentSizeChange={() => listRef.current?.scrollToEnd?.({ animated: true })}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        ListFooterComponent={
          busy ? (
            <View style={styles.bubbleAssistant}>
              <Image source={kinaAvatar} style={styles.bubbleAvatar} />
              <View style={[styles.bubble, styles.assistantBubble]}>
                <Text style={styles.typing}>···</Text>
              </View>
            </View>
          ) : showChips ? (
            <View style={styles.chips}>
              {QUICK_PROMPTS.map((prompt, i) => (
                <Pressable key={i} style={styles.chip} onPress={() => sendText(prompt)}>
                  <Text style={styles.chipText}>{copy[lang][4 + i]}</Text>
                </Pressable>
              ))}
            </View>
          ) : null
        }
        renderItem={({ item }) =>
          item.role === 'user' ? (
            <View style={styles.bubbleUser}>
              <View style={[styles.bubble, styles.userBubble]}>
                <Text style={styles.userText}>{item.text}</Text>
              </View>
            </View>
          ) : (
            <View style={styles.bubbleAssistant}>
              <Image source={kinaAvatar} style={styles.bubbleAvatar} />
              <View style={styles.bubbleColumn}>
                <View style={[styles.bubble, styles.assistantBubble]}>
                  <Text style={styles.assistantText}>{item.text}</Text>
                </View>
                {/* --- widget renderer ----------------------------------- */}
                {item.widget?.type === 'form' ? (
                  <FormWidget
                    widget={item.widget}
                    values={formValues}
                    onValue={(name, value) => setFormValues((prev) => ({ ...prev, [name]: value }))}
                    onSubmit={() => submitForm(item.widget)}
                    submitting={busy}
                  />
                ) : null}
                {item.widget?.type === 'confirmation_card' ? (
                  <ConfirmationWidget widget={item.widget} />
                ) : null}
                {/* --- citation badges ----------------------------------- */}
                {item.citations?.length ? (
                  <View style={styles.citations}>
                    {item.citations.map((c) => (
                      <View key={c.id} style={styles.citation}>
                        <Text style={styles.citationText} numberOfLines={1}>
                          📎 {c.title}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                {item.meta?.route ? (
                  <Text style={styles.metaText}>
                    {item.meta.route} · {item.meta.model || 'no LLM'} · {item.meta.latency_ms ?? 0} ms
                  </Text>
                ) : null}
              </View>
            </View>
          )
        }
      />

      {/* ---- composer ---------------------------------------------- */}
      <View style={styles.composer}>
        <TextInput
          style={styles.input}
          value={draft}
          placeholder={w[3]}
          placeholderTextColor="#9aa5b1"
          multiline
          onChangeText={setDraft}
          editable={!busy}
        />
        <Pressable
          style={[styles.sendBtn, (!draft.trim() || busy) && styles.sendBtnDisabled]}
          disabled={!draft.trim() || busy}
          onPress={() => sendText(draft)}
        >
          <Text style={styles.sendText}>↑</Text>
        </Pressable>
      </View>

      {/* ---- architecture / debug drawer --------------------------- */}
      <Modal visible={debug} transparent animationType="slide" onRequestClose={() => setDebug(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.drawer}>
            <View style={styles.drawerHeader}>
              <Text style={styles.drawerTitle}>{w[19]}</Text>
              <Pressable onPress={() => setDebug(false)}>
                <Text style={styles.drawerClose}>{w[10]}</Text>
              </Pressable>
            </View>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 30 }}>
              <Text style={styles.drawerLabel}>{w[14]}</Text>
              <Text style={styles.drawerValue}>{sessionMeta?.model || '—'}</Text>
              <Text style={styles.drawerLabel}>{w[15]}</Text>
              <Text style={styles.drawerValue}>{sessionMeta?.route || '—'}</Text>
              <Text style={styles.drawerLabel}>{w[16]}</Text>
              <Text style={styles.drawerValue}>
                {sessionMeta?.latency_ms != null ? sessionMeta.latency_ms + ' ms' : '—'}
              </Text>
              <Text style={styles.drawerLabel}>{w[17]}</Text>
              <Text style={styles.drawerValue}>{latestForm?.widget?.title || w[18]}</Text>
              <Text style={styles.drawerLabel}>{w[12]}</Text>
              {messages
                .flatMap((m) => m.citations || [])
                .slice(0, 6)
                .map((c, i) => (
                  <View key={i} style={styles.debugCitation}>
                    <Text style={styles.debugCitationText} numberOfLines={2}>
                      {c.title}
                    </Text>
                    <Text style={styles.debugScore}>score {c.score}</Text>
                  </View>
                ))}
              <Text style={styles.drawerLabel}>{w[20 - 1]}</Text>
              {messages.slice(-6).map((m, i) => (
                <Text key={i} style={styles.historyLine} numberOfLines={1}>
                  {m.role === 'user' ? 'you' : 'kina'}: {m.text.replace(/\n/g, ' ')}
                </Text>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const blue = '#0a5ad6',
  ink = '#101828',
  muted = '#667085',
  bg = '#f4f7fb';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#e4eaf3',
    backgroundColor: '#fff',
  },
  embedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#e4eaf3',
    backgroundColor: '#fff',
  },
  embedStatus: { fontSize: 11, color: muted, flex: 1 },
  avatar: { width: 42, height: 42, borderRadius: 21, marginRight: 10, backgroundColor: '#e4eaf3' },
  title: { fontSize: 16, fontWeight: '700', color: ink },
  subtitle: { fontSize: 11, color: muted, marginTop: 2 },
  langBtn: {
    paddingHorizontal: 8,
    height: 34,
    justifyContent: 'center',
    borderRadius: 17,
    backgroundColor: '#eef2f8',
    marginRight: 6,
  },
  langText: { color: blue, fontSize: 12, fontWeight: '600' },
  debugBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#eef2f8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  debugBtnText: { fontSize: 15, color: blue },
  list: { padding: 12, paddingBottom: 8 },
  bubbleAssistant: { flexDirection: 'row', alignSelf: 'flex-start', maxWidth: '88%', marginBottom: 12 },
  bubbleAvatar: { width: 26, height: 26, borderRadius: 13, marginRight: 8, marginTop: 2 },
  bubbleColumn: { flex: 1 },
  bubbleUser: { alignSelf: 'flex-end', maxWidth: '80%', marginBottom: 12 },
  bubble: { borderRadius: 18, paddingHorizontal: 13, paddingVertical: 9 },
  assistantBubble: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 4,
    borderWidth: 1,
    borderColor: '#e4eaf3',
  },
  userBubble: { backgroundColor: blue, borderBottomRightRadius: 4 },
  assistantText: { color: ink, fontSize: 14, lineHeight: 20 },
  userText: { color: '#fff', fontSize: 14, lineHeight: 20 },
  typing: { color: muted, fontSize: 13 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
  chip: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cfdcf5',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginRight: 8,
    marginBottom: 8,
  },
  chipText: { color: blue, fontSize: 12.5, fontWeight: '500' },
  citations: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 },
  citation: {
    backgroundColor: '#e8f0fe',
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 4,
    marginRight: 6,
    marginBottom: 4,
  },
  citationText: { color: blue, fontSize: 11 },
  metaText: { color: '#98a2b3', fontSize: 10, marginTop: 4 },
  widget: {
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#dbe3f0',
    padding: 13,
    marginTop: 8,
    borderTopLeftRadius: 4,
  },
  widgetTitle: { fontSize: 14.5, fontWeight: '700', color: ink, marginBottom: 10 },
  field: { marginBottom: 12 },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: ink, marginBottom: 5 },
  fieldInput: {
    backgroundColor: '#f7f9fc',
    borderWidth: 1,
    borderColor: '#dbe3f0',
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13.5,
    color: ink,
  },
  fieldTextarea: { minHeight: 64, textAlignVertical: 'top' },
  fieldError: {
    backgroundColor: '#fdf3f3',
    borderWidth: 1,
    borderColor: '#e5a3a3',
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13.5,
    color: ink,
  },
  errorText: { color: '#c0392b', fontSize: 11, marginTop: 4 },
  dropdownWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  option: {
    backgroundColor: '#f7f9fc',
    borderWidth: 1,
    borderColor: '#dbe3f0',
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 7,
    marginRight: 7,
    marginBottom: 7,
  },
  optionText: { color: ink, fontSize: 12.5 },
  optionActive: { backgroundColor: '#e3edff', borderColor: blue },
  optionTextActive: { color: blue, fontWeight: '600' },
  submitBtn: {
    backgroundColor: blue,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 4,
  },
  submitText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  confirmBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#e1f5e8',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    alignSelf: 'flex-start',
  },
  confirmBadgeText: { color: '#1e8e4e', fontSize: 17, fontWeight: '700' },
  confirmRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 7 },
  confirmLabel: { color: muted, fontSize: 12, flex: 0.38 },
  confirmValue: { color: ink, fontSize: 12.5, fontWeight: '600', flex: 0.62, textAlign: 'right' },
  confirmFooter: {
    color: muted,
    fontSize: 11,
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#edf1f7',
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#e4eaf3',
    backgroundColor: '#fff',
  },
  input: {
    flex: 1,
    backgroundColor: '#f1f4f9',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 14,
    color: ink,
    maxHeight: 100,
    marginRight: 8,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: { backgroundColor: '#b7cdf1' },
  sendText: { color: '#fff', fontSize: 18, fontWeight: '700' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(16,24,40,0.4)', justifyContent: 'flex-end' },
  drawer: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '70%',
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 20,
  },
  drawerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  drawerTitle: { fontSize: 15, fontWeight: '700', color: ink },
  drawerClose: { color: blue, fontSize: 13, fontWeight: '600' },
  drawerLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: muted,
    marginTop: 14,
    marginBottom: 3,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  drawerValue: { fontSize: 13.5, color: ink },
  debugCitation: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#f7f9fc',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
    marginBottom: 5,
  },
  debugCitationText: { color: ink, fontSize: 11.5, flex: 1, marginRight: 8 },
  debugScore: { color: blue, fontSize: 10.5, fontWeight: '600' },
  historyLine: { color: muted, fontSize: 11.5, marginBottom: 3 },
});

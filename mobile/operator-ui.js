import React from 'react';
import { Image, Pressable, StyleSheet, Text, View, TextInput } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Feather from '@expo/vector-icons/Feather';
export const blue = '#0D47A1',
  ink = '#132239',
  muted = '#58687B',
  green = '#147448',
  red = '#BE3439',
  teal = '#087F79',
  orange = '#B35312';
export const states = {
  completed: 'Cycle completed',
  accepted: 'Hub received request',
  requested: 'Request saved',
  unknown: 'Result unknown',
  failed: 'Feed failed',
};
export function Icon({ name, size = 21, color = ink }) {
  if (name === 'test') return <MaterialCommunityIcons name="flask-outline" size={size} color={color} />;
  return <Feather name={name} size={size} color={color} />;
}
export function Tap({ children, onPress, disabled, style, label, selected }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [style, (pressed || disabled) && { opacity: disabled ? 0.46 : 0.68 }]}
    >
      {children}
    </Pressable>
  );
}
export function Button({ children, onPress, disabled, outline = false, icon }) {
  return (
    <Tap disabled={disabled} onPress={onPress} style={[s.button, outline && { backgroundColor: 'white' }]}>
      {icon && <Icon name={icon} size={19} color={outline ? blue : 'white'} />}
      <Text
        style={{
          fontWeight: '700',
          fontSize: 16,
          color: outline ? blue : 'white',
        }}
      >
        {children}
      </Text>
    </Tap>
  );
}
export function Pill({ text, color = green }) {
  return (
    <View style={[s.pill, { backgroundColor: color + '14' }]}>
      <Text style={{ fontSize: 12, fontWeight: '700', color }}>{text}</Text>
    </View>
  );
}
export function Heading({ children, link, onPress }) {
  return (
    <View style={s.between}>
      <Text style={s.heading}>{children}</Text>
      {link && (
        <Tap onPress={onPress} style={{ paddingVertical: 6 }}>
          <Text style={s.link}>{link}</Text>
        </Tap>
      )}
    </View>
  );
}
export function Filters({ options, value, onChange }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {options.map((option) => (
        <Tap
          key={option}
          selected={option === value}
          onPress={() => onChange(option)}
          style={{
            flexGrow: 1,
            minHeight: 44,
            paddingHorizontal: 10,
            borderRadius: 14,
            backgroundColor: option === value ? blue : 'white',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <Text style={{ fontWeight: '600', color: option === value ? 'white' : ink }}>{option}</Text>
        </Tap>
      ))}
    </View>
  );
}
export function Row({ icon, title, sub, value, onPress, color = blue, photo }) {
  const content = (
    <>
      {photo ? (
        <Image
          source={require('./assets/feeder.png')}
          resizeMode="contain"
          style={{ width: 54, height: 60 }}
        />
      ) : icon ? (
        <View style={[s.symbol, { backgroundColor: color + '10' }]}>
          <Icon name={icon} color={color} />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={s.label}>{title}</Text>
        {sub && <Text style={s.small}>{sub}</Text>}
      </View>
      {typeof value === 'string' ? (
        <Text style={[s.text, { maxWidth: '50%', textAlign: 'right', fontWeight: '600' }]}>{value}</Text>
      ) : (
        value
      )}
      {onPress && <Icon name="chevron-right" size={18} color={muted} />}
    </>
  );
  return onPress ? (
    <Tap onPress={onPress} style={s.row}>
      {content}
    </Tap>
  ) : (
    <View style={s.row}>{content}</View>
  );
}
export function Portion({ amount, setAmount, max }) {
  return (
    <View style={{ gap: 12 }}>
      <Text style={s.label}>Feed amount (g)</Text>
      <View style={[s.between, s.input]}>
        <Tap
          label="Decrease by 5 grams"
          style={s.step}
          onPress={() => setAmount(String(Math.max(1, Number(amount || 0) - 5)))}
        >
          <Icon name="minus" color={blue} />
        </Tap>
        <TextInput
          accessibilityLabel="Feed amount in grams"
          value={amount}
          maxLength={5}
          onChangeText={setAmount}
          keyboardType="number-pad"
          style={{
            flex: 1,
            textAlign: 'center',
            fontSize: 32,
            fontWeight: '700',
            color: ink,
          }}
        />
        <Text style={s.heading}>g</Text>
        <Tap
          label="Increase by 5 grams"
          style={s.step}
          onPress={() => setAmount(String(Math.min(max, Number(amount || 0) + 5)))}
        >
          <Icon name="plus" color={blue} />
        </Tap>
      </View>
      <Text style={s.small}>Allowed range 1–{max} g</Text>
    </View>
  );
}
export const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff' },
  header: {
    minHeight: 56,
    alignItems: 'center',
    flexDirection: 'row',
    paddingHorizontal: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#DDE4EC',
  },
  title: {
    flex: 1,
    fontWeight: '700',
    fontSize: 19,
    textAlign: 'center',
    color: ink,
  },
  hit: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    gap: 15,
    padding: 18,
    paddingBottom: 36,
    maxWidth: 800,
    width: '100%',
    alignSelf: 'center',
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#E4E9F0',
    paddingHorizontal: 15,
    shadowColor: '#203D62',
    shadowOpacity: 0.07,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  heading: { flexShrink: 1, fontSize: 18, fontWeight: '700', color: ink },
  label: { fontSize: 16, fontWeight: '600', color: ink },
  text: { fontSize: 15, lineHeight: 22, color: ink },
  small: { fontSize: 13, color: muted, lineHeight: 19 },
  link: { fontSize: 14, color: blue, fontWeight: '600' },
  row: {
    minHeight: 66,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  between: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 9,
  },
  tile: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 3,
    paddingVertical: 16,
    gap: 6,
  },
  number: { fontWeight: '700', fontSize: 25 },
  symbol: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  pill: { paddingVertical: 5, paddingHorizontal: 10, borderRadius: 20 },
  button: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 12,
    backgroundColor: blue,
    borderWidth: 1,
    borderColor: blue,
    borderRadius: 9,
  },
  step: {
    height: 48,
    width: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  input: {
    backgroundColor: 'white',
    borderRadius: 10,
    borderColor: '#CCD6E2',
    borderWidth: 1,
    padding: 10,
    fontSize: 17,
    color: ink,
  },
  nav: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderColor: '#E4E9F0',
    paddingVertical: 7,
  },
  tab: { flex: 1, alignItems: 'center', gap: 5, paddingVertical: 5 },
  notice: { backgroundColor: '#FFF3DB', padding: 14, borderRadius: 9 },
  line: { height: 1, backgroundColor: '#E9EDF2' },
  center: { alignItems: 'center', gap: 12, paddingVertical: 12 },
  navAvatar: { width: 34, height: 34, borderRadius: 17, borderColor: '#B8D7FF', borderWidth: 2 },
  tabIcon: {
    minHeight: 34,
    width: 50,
    maxWidth: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
  },
  inlineAction: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44 },
  pond: { flexGrow: 1, paddingVertical: 16, gap: 9 },
  hero: { backgroundColor: '#103967', overflow: 'hidden', borderRadius: 22, padding: 21 },
  ripple: {
    position: 'absolute',
    width: 190,
    height: 190,
    right: -48,
    top: -44,
    borderRadius: 150,
    borderWidth: 26,
    borderColor: '#194978',
  },
  eyebrow: { fontSize: 11, letterSpacing: 1.4, color: '#9FE5DD', fontWeight: '700' },
  heroLabel: { color: '#EFF7FF', fontSize: 16, marginTop: 17, fontWeight: '600' },
  heroNumber: { fontSize: 42, color: 'white', fontWeight: '700' },
  heroNote: { fontSize: 13, color: '#D9E8FA' },
  heroStats: {
    marginTop: 19,
    paddingTop: 13,
    borderTopWidth: 1,
    borderColor: '#42638A',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  stat: { flexGrow: 1, flexBasis: 65, minHeight: 48, gap: 3 },
  statValue: { fontSize: 24, fontWeight: '700' },
  chatBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#E4E9F0',
    backgroundColor: '#FFFFFF',
  },
});

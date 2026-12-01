import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export const colors = {navy:'#102F50',blue:'#0D47A1',green:'#126756',amber:'#825020',ink:'#172F43',muted:'#526B79',line:'#D6E2E7',page:'#F4F7F8'};
export const states = {requested:'Request saved',accepted:'Hub received request',completed:'Cycle completed',failed:'Feed failed',unknown:'Result unknown'};
export function Button({children,onPress,disabled=false,secondary=false}) {
  return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
    style={({pressed})=>[s.button,secondary && s.secondary,disabled && s.disabled,pressed && {opacity:0.78}]}>
    <Text style={[s.buttonText,secondary && {color:colors.blue}]}>{children}</Text></Pressable>;
}
export function Card({title,children}) {
  return <View style={s.card}>{title && <Text accessibilityRole="header" style={s.section}>{title}</Text>}{children}</View>;
}
export function HistoryRow({item}) {
  return <View style={s.row}><View style={{flex:1}}><Text style={s.item}>{item.amount} {item.unit} requested</Text>
    <Text style={s.small}>{new Date(item.created).toLocaleString()}</Text></View>
    <Text style={[s.outcome,{color:item.state==='completed'?colors.green:colors.amber}]}>{states[item.state] ?? item.state}</Text></View>;
}
export const s=StyleSheet.create({
  root:{flex:1,backgroundColor:colors.page},mast:{paddingHorizontal:20,paddingVertical:16,backgroundColor:colors.navy,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  brand:{color:'#FFFFFF',fontSize:22,fontWeight:'800',letterSpacing:1.1},mode:{color:'#BFE3DD',fontWeight:'600'},
  body:{padding:18,paddingBottom:30,gap:14},title:{fontSize:30,fontWeight:'800',color:colors.navy},section:{fontSize:19,fontWeight:'700',color:colors.ink},
  card:{backgroundColor:'white',borderWidth:1,borderColor:colors.line,borderRadius:14,padding:16,gap:12},
  item:{fontWeight:'700',fontSize:17,color:colors.ink},small:{color:colors.muted,fontSize:14,lineHeight:20},copy:{color:colors.ink,fontSize:16,lineHeight:23},
  button:{minHeight:46,borderRadius:9,backgroundColor:colors.blue,padding:12,alignItems:'center',justifyContent:'center'},buttonText:{color:'white',fontWeight:'700',fontSize:16},
  secondary:{backgroundColor:'#EAF1F7'},disabled:{opacity:0.45},row:{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:8},
  outcome:{fontWeight:'700',flexShrink:1,textAlign:'right'},input:{borderWidth:1,borderColor:colors.line,borderRadius:9,padding:12,fontSize:20,color:colors.ink},
  nav:{flexDirection:'row',backgroundColor:'white',borderTopWidth:1,borderColor:colors.line},tab:{flex:1,alignItems:'center',paddingVertical:15,borderTopWidth:3,borderColor:'transparent'},
  tabText:{fontSize:14,color:colors.muted,fontWeight:'600'},notice:{backgroundColor:'#FFF3DB',padding:14,borderRadius:9},metric:{fontSize:27,fontWeight:'800',color:colors.navy}
});

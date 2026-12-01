import React, { useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { randomUUID } from 'expo-crypto';
import { getFeederBackend } from './backend';
import { demoHub, DEMO_HUB } from './demoHub';
import FeederHelp from './FeederHelp';
import { Button, Card, HistoryRow, colors, s, states } from './operator-ui';

const tabs = ['Dashboard','Feeders','History','Help'];
function Operator() {
  const [screen,setScreen] = useState('Dashboard');
  const [nodes,setNodes] = useState([]);
  const [nodeId,setNodeId] = useState(null);
  const [entries,setEntries] = useState([]);
  const [amount,setAmount] = useState('20');
  const [connected,setConnected] = useState(false);
  const [drop,setDrop] = useState(false);
  const [busy,setBusy] = useState(true);
  const [message,setMessage] = useState('');
  const [hasMore,setHasMore] = useState(false);
  const lock = useRef(false);
  const backend = () => getFeederBackend(demoHub);
  const selected = nodes.find(n=>n.node===nodeId);
  const online = connected && Boolean(selected?.reachable);
  const pending = entries.find(e=>!e.reviewed && ['requested','unknown','accepted'].includes(e.state));
  const valid = /^\d+$/.test(amount) && Number.isSafeInteger(Number(amount)) && Number(amount)>0 && Number(amount)<=selected?.maximum;

  async function load(api,preferred=nodeId) {
    const list = await api.listFeeders(DEMO_HUB);
    const id = list.some(n=>n.node===preferred) ? preferred : list[0]?.node;
    const history = id ? await api.history(DEMO_HUB,id) : [];
    setNodes(list); setNodeId(id ?? null); setEntries(history); setHasMore(history.length===30);
  }
  async function action(work) {
    if(lock.current) return;
    lock.current=true; setBusy(true); setMessage('');
    try { await work(await backend()); }
    catch(error) { setMessage(error?.message || 'Could not complete the action.'); }
    finally { lock.current=false; setBusy(false); }
  }
  useEffect(()=>{ action(api=>load(api)); },[]);
  useEffect(()=>{
    const back=BackHandler.addEventListener('hardwareBackPress',()=>{
      if (screen==='Dashboard') return false;
      setScreen(screen==='Manual feed'?'Feeders':'Dashboard'); return true;
    });
    return ()=>back.remove();
  },[screen]);

  function navigate(next) { setMessage(''); setScreen(next); }
  function connect() {
    action(async api=>{
      demoHub.reconnect();
      try {
        await api.sync(DEMO_HUB);
        await load(api); setConnected(true);
      } catch(error) { demoHub.disconnect(); setConnected(false); throw error; }
    });
  }
  function disconnect() {
    demoHub.disconnect(); setConnected(false); setMessage('');
  }
  function confirm() {
    if (!online || !valid || pending || busy) return;
    const request={hub:DEMO_HUB,node:nodeId,amount:Number(amount),unit:selected.unit,id:randomUUID()};
    Alert.alert('Confirm simulated feed',selected.name+' · '+selected.pond+'\n'+amount+' '+selected.unit,[
      {text:'Cancel',style:'cancel'},
      {text:'Confirm feed',onPress:()=>action(async api=>{
        if (drop) { demoHub.dropNextReply(); setDrop(false); }
        const receipt=await api.feed(request);
        if (receipt.state==='unknown') disconnect();
        await load(api); setScreen('History');
        setMessage(receipt.state==='unknown'?'The cycle may have run. Reconnect to retrieve its result before feeding again.':states[receipt.state]);
      })}
    ]);
  }
  const list = nodes.map(n=><Pressable key={n.node} disabled={busy} accessibilityRole="button" onPress={()=>action(async api=>{
    await load(api,n.node); setScreen('Manual feed'); setAmount(String(Math.min(20,n.maximum)));
  })}><View style={s.row}><View style={{flex:1}}><Text style={s.item}>{n.name}</Text><Text style={s.small}>{n.pond} · {connected && n.reachable?'Online':'Last known'}</Text></View><Text style={{color:colors.blue}}>Open ›</Text></View></Pressable>);
  const connection=<Card title="Feeder hub"><Text style={s.item}>{connected?'Connected':'Disconnected'}</Text>
    <Text style={s.small}>Local simulator · {DEMO_HUB}</Text>
    <Button disabled={busy} onPress={connected?disconnect:connect} secondary={connected}>{connected?'Disconnect':'Connect to demo hub'}</Button>
    {connected && <Button secondary disabled={busy} onPress={connect}>Sync now</Button>}</Card>;

  return <SafeAreaView style={s.root}><StatusBar style="dark"/>
    <View style={s.mast}><Text style={s.brand}>IKAN</Text><Text style={s.mode}>Feeder simulator</Text></View>
    {screen==='Help'?<FeederHelp/>:<ScrollView key={screen} keyboardShouldPersistTaps="handled" contentContainerStyle={s.body}>
      <Text accessibilityRole="header" style={s.title}>{screen==='Dashboard'?'Pond overview':screen}</Text>
      {message ? <View style={s.notice}><Text accessibilityLiveRegion="polite" style={s.copy}>{message}</Text></View>:null}
      {screen==='Dashboard' && <>{connection}<Card title="Feeders">{nodes.length?list:<Text style={s.small}>Connect to load the feeder list.</Text>}</Card>
        <Card title="Latest feed">{entries[0]?<HistoryRow item={entries[0]}/>:<Text style={s.small}>No feed requests on this phone yet.</Text>}</Card></>}
      {screen==='Feeders' && <><Card title="Pond feeders">{nodes.length?list:<Text style={s.small}>Connect to discover the demo feeder.</Text>}</Card>{connection}</>}
      {screen==='Manual feed' && selected && <><Card title={selected.name}><Text style={s.copy}>{selected.pond} · {online?'Online':'Disconnected'}</Text>
        <Text style={s.small}>Last synced {new Date(selected.seen).toLocaleString()}</Text></Card>
        <Card title="Feed portion"><Text style={s.copy}>Amount ({selected.unit})</Text>
        <TextInput accessibilityLabel="Feed amount" keyboardType="number-pad" maxLength={8} value={amount} onChangeText={setAmount} style={s.input}/>
        <Text style={s.small}>Allowed range: 1–{selected.maximum} {selected.unit}</Text>
        {pending && <Text style={s.copy}>Previous request: {states[pending.state]}. Reconnect and sync to check the result.</Text>}
        <Button disabled={!online || !valid || Boolean(pending) || busy} onPress={confirm}>Review feed</Button></Card>
        {!online && connection}
        <Card title="Manual test controls"><Text style={s.small}>Simulate a lost reply after the next confirmed cycle to exercise recovery.</Text>
        <Button secondary disabled={busy || !online} onPress={()=>setDrop(v=>!v)}>{drop?'Cancel simulated reply loss':'Drop next reply'}</Button></Card></>}
      {screen==='History' && <><Card title={selected?.name ?? 'Feed requests'}>
        <Text style={s.small}>Requests from this phone · newest first</Text>
        {entries.length ? entries.map(e=><HistoryRow item={e} key={e.id}/>):<Text style={s.copy}>No feeds recorded yet.</Text>}
        {hasMore && <Button secondary disabled={busy} onPress={()=>action(async api=>{
          const last=entries[entries.length-1];
          const page=await api.history(DEMO_HUB,nodeId,last);
          setEntries(rows=>[...rows,...page]);setHasMore(page.length===30);
        })}>Load earlier feeds</Button>}</Card>{connection}</>}
    </ScrollView>}
    <View style={s.nav}>{tabs.map(tab=>{
      const active=screen===tab || (screen==='Manual feed' && tab==='Feeders');
      return <Pressable key={tab} accessibilityRole="tab" accessibilityState={{selected:active}} style={[s.tab,active && {borderColor:colors.blue}]}
        onPress={()=>navigate(tab)}><Text style={[s.tabText,active && {color:colors.blue}]}>{tab}</Text></Pressable>;
    })}</View>
  </SafeAreaView>;
}
export default function App(){ return <SafeAreaProvider><Operator/></SafeAreaProvider>; }

import React,{useState} from "react";
import {View,Text,TextInput,ScrollView,Pressable,StyleSheet} from "react-native";
import {Check,ChevronDown,ChevronLeft,ChevronRight,Clock3,SlidersHorizontal} from "lucide-react-native";
import {colors,themed} from "./theme";
import {PrimaryButton} from "./ui";
import type {ExerciseInsight} from "./data";

type Row={weight:string;reps:string;done?:boolean;kind?:string};
const clock=(v:number)=>String(Math.floor(v/60)).padStart(2,"0")+":"+String(v%60).padStart(2,"0");
function Stepper({label,value,step,change}:{label:string;value:string;step:number;change:(s:string)=>void}){
  const adjust=(dir:number)=>change(String(Math.max(0,Math.round(((Number(value)||0)+dir*step)*100)/100)));
  return <View style={{flex:1,gap:8}}>
    <Text style={s.text}>{label}</Text>
    <View style={s.step}>
      <Pressable accessibilityLabel={"Decrease "+label} style={s.hit} onPress={()=>adjust(-1)}><Text style={s.sign}>−</Text></Pressable>
      <TextInput accessibilityLabel={label} selectTextOnFocus keyboardType={label==="Reps"?"number-pad":"decimal-pad"} placeholder="–" placeholderTextColor={colors.mutedForeground} value={value} onChangeText={change} style={s.value}/>
      <Pressable accessibilityLabel={"Increase "+label} style={s.hit} onPress={()=>adjust(1)}><Text style={s.sign}>+</Text></Pressable>
    </View>
  </View>
}
export function Focus(p:{
  day:string;elapsed:number;names:string[];sets:Record<string,Row[]>;insights:Record<string,ExerciseInsight>;
  weightStep:number;rest:number;total:number;remaining:number;running:boolean;restFor:string|null;byEx:Record<string,number>;
  undoIndex:number;hide:()=>void;review:()=>void;advanced:()=>void;extend:()=>void;skip:()=>void;undo:()=>void;
  start:()=>void;started:boolean;remember:(name:string,v:number)=>void;add:(name:string)=>void;
  log:(name:string,i:number)=>void;change:(name:string,i:number,field:"weight"|"reps",value:string)=>void;
  targets:Record<string,{sets:string;reps:string}>;
}){
 const [cursor,go]=useState(()=>Math.max(0,p.names.findIndex(n=>p.sets[n]?.some(r=>!r.done))));
 const [pick,select]=useState<number|null>(null);
 const [picker,toggle]=useState(false);
 const pos=Math.min(cursor,p.names.length-1), name=p.names[pos], rows=p.sets[name]??[];
 const next=rows.findIndex(r=>!r.done);
 const index=pick!==null&&rows[pick]?pick:next;
 const active=rows[index];
 const duration=p.byEx[name]??p.rest;
 const last=p.insights[name]?.lastSets;
 const nav=(i:number)=>{go(i);select(null);toggle(false)};
 const nextExercise=p.names.findIndex((n,i)=>i!==pos&&p.sets[n]?.some(r=>!r.done));
 const after=next>=0?"Set "+(next+1)+" of "+rows.length:nextExercise>=0?p.names[nextExercise]:"Review workout";
 const title=/^(push|pull|legs|upper|lower)$/i.test(p.day)?p.day+" day":p.day;
 return <View style={{flex:1,paddingHorizontal:18}}>
  <View style={[s.line,{minHeight:54}]}>
    <Pressable accessibilityLabel="Minimize workout" onPress={p.hide} style={s.hit}><ChevronDown color={colors.foreground} size={24}/></Pressable>
    <Pressable style={{flex:1}} disabled={p.started} onPress={p.start}><Text numberOfLines={1} style={[s.heading,{fontSize:21,textAlign:"center"}]}>{title} · {p.started?clock(p.elapsed):"Start"}</Text></Pressable>
    <Pressable onPress={p.review} style={{padding:10}}><Text style={s.link}>Finish</Text></Pressable>
  </View>
  <View style={{flexDirection:"row",gap:5,marginVertical:9}}>
    {p.names.map((n,i)=><View key={n} style={{height:4,flex:1,borderRadius:4,backgroundColor:i===pos||p.sets[n]?.every(r=>r.done)?colors.brand:colors.border}}/>)}
  </View>
  <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{paddingBottom:14}}>
   <View style={[s.line,{marginTop:12}]}>
     <Text style={[s.heading,{flex:1,fontSize:34}]}>{name}</Text>
     <Pressable accessibilityLabel="All exercises and advanced controls" style={s.hit} onPress={p.advanced}><SlidersHorizontal color={colors.mutedForeground} size={20}/></Pressable>
   </View>
   <View style={s.line}>
     <Text style={[s.sub,{flex:1}]}>Exercise {pos+1} of {p.names.length}{p.targets[name]?.reps?"   ·   "+p.targets[name].reps+" reps":""}</Text>
     <Pressable accessibilityLabel="Previous exercise" style={s.hit} disabled={pos===0||p.running} onPress={()=>nav(pos-1)}><ChevronLeft size={20} color={pos===0?colors.input:colors.foreground}/></Pressable>
     <Pressable accessibilityLabel="Next exercise" style={s.hit} disabled={pos+1===p.names.length||p.running} onPress={()=>nav(pos+1)}><ChevronRight size={20} color={pos+1===p.names.length?colors.input:colors.foreground}/></Pressable>
   </View>
   <View style={[s.line,s.rule,{height:38}]}>
    {["SET","PREVIOUS","KG","REPS","✓"].map((v,i)=><Text key={v} style={[s.col,{flex:i===1?2:1,fontSize:13,fontFamily:"Strong"}]}>{v}</Text>)}
   </View>
   {rows.map((r,i)=>{
     const prev=last?.find(x=>x.set_number===i+1);
     return <Pressable key={i} accessibilityLabel={"Edit set "+(i+1)} disabled={p.running} onPress={()=>select(i)} style={[s.line,s.rule,{minHeight:48},index===i&&{backgroundColor:colors.brand+"30"}]}>
       {[r.kind&&r.kind!=="N"?r.kind:String(i+1),prev?(prev.weight??"–")+" × "+(prev.reps??"–"):"–",r.weight||"–",r.reps||"–"].map((v,j)=><Text key={j} style={[s.col,{flex:j===1?2:1}]}>{v}</Text>)}
       <View style={{flex:1,alignItems:"center"}}><View style={{width:23,height:23,borderWidth:1,borderRadius:6,borderColor:colors.mutedForeground,backgroundColor:r.done?colors.primary:"transparent",alignItems:"center",justifyContent:"center"}}>{r.done&&<Check color={colors.primaryForeground} size={19}/>}</View></View>
     </Pressable>
   })}
   {p.running?<View>
     <View style={[s.line,s.rule,{paddingVertical:17}]}>
      <Text style={[s.text,{flex:1}]}>{p.undoIndex>=0?"Set "+(p.undoIndex+1)+" logged":p.restFor}</Text>
      {p.undoIndex>=0&&<Pressable onPress={()=>{select(null);p.undo()}} hitSlop={10}><Text style={s.link}>Undo</Text></Pressable>}
     </View>
     <Text style={[s.heading,{marginTop:22}]}>Rest</Text>
     <Text style={[s.heading,{fontSize:76}]}>{clock(p.remaining)}</Text>
     <View style={{height:5,backgroundColor:colors.border,borderRadius:5}}><View style={{width:(100*Math.min(1,p.remaining/Math.max(1,p.total)))+"%" as `${number}%`,height:5,borderRadius:5,backgroundColor:colors.brand}}/></View>
     <Text style={[s.sub,{marginTop:12}]}>Next · {after}</Text>
   </View>:<>
    <View style={[s.line,{marginTop:16,marginBottom:13}]}>
      <Text style={s.heading}>{active?"Set "+(index+1)+" of "+rows.length:"Exercise complete"}</Text>
      <Pressable onPress={()=>{p.add(name);select(rows.length)}} hitSlop={9}><Text style={s.link}>+ Set</Text></Pressable>
    </View>
    {active&&<View style={[s.line,{gap:12}]}>
      <Stepper label="Weight (kg)" step={p.weightStep} value={active.weight} change={v=>p.change(name,index,"weight",v)}/>
      <Stepper label="Reps" step={1} value={active.reps} change={v=>p.change(name,index,"reps",v)}/>
    </View>}
    {active?.done&&<Pressable onPress={()=>{p.log(name,index);select(null)}} style={{paddingTop:15}}><Text style={s.link}>Mark incomplete</Text></Pressable>}
    <Pressable onPress={()=>toggle(!picker)} style={[s.line,s.rule,{marginTop:16,paddingVertical:17,borderTopWidth:1,borderTopColor:colors.border}]}>
      <Text style={[s.text,{flex:1}]}>Rest after set</Text><Clock3 size={17} color={colors.foreground}/><Text style={[s.text,{marginLeft:8}]}>{clock(duration)}</Text>
    </Pressable>
    {picker&&<View style={s.line}>{[30,60,90,120,180].map(v=><Pressable key={v} onPress={()=>{p.remember(name,v);toggle(false)}} style={{paddingVertical:15}}><Text style={s.link}>{clock(v)}</Text></Pressable>)}</View>}
    <Pressable onPress={p.advanced} style={{paddingVertical:14}}><Text style={s.sub}>All exercises · Notes · Supersets</Text></Pressable>
   </>}
  </ScrollView>
  <View style={{paddingVertical:12}}>
   {p.running?<View style={[s.line,{gap:10}]}>
    <Pressable style={s.restButton} onPress={p.extend}><Text style={s.heading}>+15 sec</Text></Pressable>
    <Pressable style={s.restButton} onPress={p.skip}><Text style={s.heading}>Skip rest</Text></Pressable>
   </View>:<PrimaryButton label={active?active.done?"Done editing":"Log set":nextExercise>=0?"Next exercise →":"Review workout"} onPress={()=>{
     if(!active){if(nextExercise>=0)nav(nextExercise);else p.review();return;}
     if(!active.done)p.log(name,index);
     select(null);
   }}/>}
  </View>
 </View>
}
const s=themed(()=>StyleSheet.create({
 line:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
 rule:{borderBottomColor:colors.border,borderBottomWidth:1},
 heading:{fontFamily:"Sprint",fontSize:23,color:colors.primary},
 text:{fontFamily:"Body",fontSize:17,color:colors.foreground},
 sub:{fontFamily:"Body",fontSize:16,color:colors.mutedForeground},
 link:{fontFamily:"Strong",fontSize:17,color:colors.brand},
 col:{fontFamily:"Body",fontSize:17,color:colors.foreground,textAlign:"center"},
 hit:{minHeight:44,minWidth:38,alignItems:"center",justifyContent:"center"},
 step:{flexDirection:"row",borderWidth:1,borderColor:colors.input,borderRadius:10,alignItems:"center",minHeight:58},
 sign:{fontFamily:"Body",fontSize:23,color:colors.foreground},
 value:{fontFamily:"Strong",fontSize:22,flex:1,paddingHorizontal:0,textAlign:"center",color:colors.foreground,minWidth:0},
 restButton:{borderWidth:1,borderRadius:9,borderColor:colors.mutedForeground,alignItems:"center",flex:1,paddingVertical:14}
}));

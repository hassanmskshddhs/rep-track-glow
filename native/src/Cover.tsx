import {LinearGradient} from "expo-linear-gradient";
import {ImagePlus,X} from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { Alert, Image, Platform, Pressable, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { colors } from "./ui";
const covers={
  push:require("../assets/push.jpg"),pull:require("../assets/pull.jpg"),legs:require("../assets/legs.jpg"),
  arms:require("../assets/arms.jpg"),gym:require("../assets/gym.jpg")
};
export function Cover({ uid, id,name,count,subtitle,start }: { start:()=>void; uid: string; id: string; name:string;count:number;subtitle:string }) {
  const key = "ironlog:cover:" + uid + ":" + id;
  const [uri, set] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(key)
      .then((value) => {
        if (live) set(value);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [key]);
  const update = async (clear: boolean) => {
    try {
      let next: string | null = null;
      if (clear) await AsyncStorage.removeItem(key);
      else {
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          allowsEditing: true,
          aspect: [2, 1],
          quality: 0.76,
        });
        if (result.canceled) return;
        next = result.assets[0].uri;
        if (Platform.OS !== "web") {
          const target = FileSystem.documentDirectory + "cover-" + Date.now() + ".jpg";
          await FileSystem.copyAsync({ from: next, to: target });
          next = target;
        }
        await AsyncStorage.setItem(key, next);
      }
      set(next);
      if (FileSystem.documentDirectory && uri?.startsWith(FileSystem.documentDirectory + "cover-"))
        await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    } catch {
      Alert.alert("Could not update cover");
    }
  };
  const image=/leg|squat|lower|quad/i.test(name)?covers.legs:/pull|back/i.test(name)?covers.pull:/arm|bicep|curl/i.test(name)?covers.arms:/push|chest|bench/i.test(name)?covers.push:covers.gym;
  return <View style={{borderRadius:25,overflow:"hidden",backgroundColor:"#111",borderWidth:1,borderColor:colors.border}}>
    <Image source={uri?{uri}:image} style={{position:"absolute",height:"100%",width:"100%"}} resizeMode="cover"/>
    <LinearGradient colors={["rgba(5,6,7,0.96)","rgba(5,6,7,0.69)","rgba(173,78,26,0.14)"]} locations={[0,.39,1]} start={{x:0,y:1}} end={{x:.58,y:0}} style={{padding:18,minHeight:275,justifyContent:"flex-end"}}>
      <Text style={{fontFamily:"Strong",letterSpacing:1.6,fontSize:12,color:"#fff"}}>{subtitle}</Text>
      <Text style={{fontFamily:"Strong",color:"#FFF4E0",fontSize:40,marginVertical:6,width:"80%"}} numberOfLines={2} adjustsFontSizeToFit>{/^(push|pull|legs|upper|lower)$/i.test(name)?name+" day":name}</Text>
      <Text style={{fontFamily:"Body",color:"#fff",fontSize:16}}>{count} {count===1?"exercise":"exercises"}</Text>
      <Pressable accessibilityRole="button" onPress={start} style={{alignSelf:"flex-start",paddingVertical:14,paddingHorizontal:24,marginTop:17,borderRadius:26,backgroundColor:"#FAF5ED"}}>
        <Text style={{fontFamily:"Strong",fontSize:17,color:"#161310"}}>Start workout  ↗</Text>
      </Pressable>
    </LinearGradient>
    <View style={{position:"absolute",top:4,right:4,flexDirection:"row"}}>
      {uri&&<Pressable accessibilityLabel="Remove cover" onPress={()=>void update(true)} style={{padding:12,backgroundColor:"#0008",borderRadius:22}}><X color="white" size={18}/></Pressable>}
      <Pressable onPress={()=>void update(false)} accessibilityLabel="Choose cover photo" style={{padding:12,backgroundColor:"#0008",borderRadius:22}}><ImagePlus size={18} color="white"/></Pressable>
    </View>
  </View>;
}

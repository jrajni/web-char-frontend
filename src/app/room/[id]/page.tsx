"use client";

import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export default function RoomPage() {
 const params = useParams();
 const id = params.id||"demo";
 const wsRef=useRef<WebSocket | null>(null);
const videoRef=useRef<HTMLVideoElement>(null);
  const suppressRef=useRef<boolean>(false);
  const suppressNextSeekRef=useRef<boolean>(false);
  const clientIdRef=useRef<string>("");
  const seekDebounceRef=useRef<number | null>(null);
  type ChatMessage = { from: string; text: string };
  const [chat, setChat] = useState<ChatMessage[]>([]);
const [connected, setConnected] = useState(false);
const [playBlocked, setPlayBlocked] = useState(false);
useEffect(() => {
    // generate a simple client id used to ignore our echoed messages
    clientIdRef.current = Math.random().toString(36).slice(2);
    const ws=new WebSocket((process.env.NEXT_PUBLIC_WS_URL as string || "ws://localhost:3001"));
    wsRef.current=ws;
    ws.onopen=()=>{
        setConnected(true);
        ws.send(JSON.stringify({
            type: "join",
            roomId: id,
        }));
        ws.send(JSON.stringify({
            type: "request-state",
            roomId: id,
        }));
    }
    ws.onmessage=(event)=>{
      let msg: any;
      try { msg = JSON.parse(event.data); } catch { return; }
      if (msg.senderId && msg.senderId === clientIdRef.current) return;
      const v=videoRef.current;
      switch(msg.type){
        case "state-sync":
            if(v){
              suppressRef.current=true;
              const targetTime = msg.payload?.time ?? v.currentTime;
              if(Math.abs(v.currentTime-targetTime)>0.3){
                suppressNextSeekRef.current=true;
                v.currentTime=targetTime;
              }
              if(msg.payload?.playing && v.paused){
                v.play().catch(()=>{
                  v.muted = true;
                  v.play().then(()=>setPlayBlocked(false)).catch(()=>setPlayBlocked(true));
                });
              } else if(!msg.payload?.playing && !v.paused){
                v.pause();
              }
              setTimeout(()=>{suppressRef.current=false},100);
            }
            break;
        case "play":
            if(v&&v.paused){
              suppressRef.current=true;
              v.play().catch(()=>{
                v.muted = true;
                v.play().then(()=>setPlayBlocked(false)).catch(()=>setPlayBlocked(true));
              });
              setTimeout(()=>{suppressRef.current=false},100);
            }
            break;
        case "pause":
            if(v&&!v.paused){
              suppressRef.current=true;
              v.pause();
              setTimeout(()=>{suppressRef.current=false},100);
            }
            break;
        case "seek":
            if(v){
              suppressRef.current=true;
              suppressNextSeekRef.current=true;
              v.currentTime=msg.payload?.time ?? v.currentTime;
              setTimeout(()=>{suppressRef.current=false},100);
            }
            break;
        case "set-source":
            if(v){
              suppressRef.current=true;
              v.src=msg.payload?.source ?? v.src;
              v.load();
              setTimeout(()=>{suppressRef.current=false},0);
            }
            break;
            case "chat": {
                const p = msg.payload ?? {};
                let from = p.from ?? p.user ?? p.sender ?? (p.message && p.message.from) ?? "User";
                let text = "";
                if (typeof p.message === "string") text = p.message;
                else if (p.message && typeof p.message.text === "string") text = p.message.text;
                else if (typeof p.text === "string") text = p.text;
                else text = String(p);
                setChat((c)=>[...c,{ from, text }]);
                break;
            }
      }
    }
    ws.onclose=()=>setConnected(false);
    
    return ()=>{
        ws.close();
    }
}, [id]);

useEffect(() => {
    const v=videoRef.current;
    if(!v)return;
    const send=(type:string)=>{
        const ws=wsRef.current
        if(!ws||ws.readyState!==WebSocket.OPEN)return;
        ws.send(JSON.stringify({
            type,
            roomId:id,
            payload:{time:v.currentTime},
            senderId: clientIdRef.current
        }))
    }
 
    const onPlay=()=>!suppressRef.current&&send("play");
    const onPause=()=>!suppressRef.current&&send("pause");
    const onSeek=()=>{
      if(suppressNextSeekRef.current){
        suppressNextSeekRef.current=false;
        return;
      }
      if(!suppressRef.current){
        if (seekDebounceRef.current) window.clearTimeout(seekDebounceRef.current);
        seekDebounceRef.current = window.setTimeout(()=>{
          send("seek");
        }, 120);
      }
    };

v.addEventListener("play",onPlay);
v.addEventListener("pause",onPause);
v.addEventListener("seeked",onSeek);

return ()=>{
    v.removeEventListener("play",onPlay);
    v.removeEventListener("pause",onPause);
    v.removeEventListener("seeked",onSeek);
}
},[]);


const sendChat=async(text:string)=>{
const ws=wsRef.current;
if(!ws||ws.readyState!==WebSocket.OPEN)return;
ws.send(JSON.stringify({
    type:"chat",
    roomId:id,
    payload:{message:text},
}))
}
   

  return <div>
    <h2>Room {id} - {connected?"Connected":"Disconnected"}</h2>
    <video ref={videoRef} controls width={640} height={360} >
      <source src="https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4" type="video/mp4" />
    </video>
    {playBlocked && (
      <div style={{marginTop:8}}>
        <button onClick={()=>{ const v=videoRef.current; if(!v) return; v.muted=true; v.play().then(()=>setPlayBlocked(false)).catch(()=>{}); }}>Enable playback</button>
      </div>
    )}
   
    <div className="flex flex-col gap-2">
        {chat.map((c,i)=><div key={i}><b>User {c.from}:</b> {c.text}</div>)}
    </div>
    <ChatBox onSend={sendChat} />
  </div>;
}
function ChatBox({ onSend }: { onSend: (t: string) => void }) {
    const [v, setV] = useState("");
    return (
      <div>
        <input value={v} style={{width:"50%",border:"1px solid #ccc"}} onChange={(e) => setV(e.target.value)} />
        <button onClick={() => { onSend(v); setV("") }}>Send</button>
      </div>
    );
  }

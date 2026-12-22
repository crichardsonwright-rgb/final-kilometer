const E=new TextEncoder();
await Promise.all(['wss://broker.emqx.io:8084/mqtt','wss://broker.hivemq.com:8884/mqtt','wss://test.mosquitto.org:8081/mqtt','wss://test.mosquitto.org:8081/','wss://mqtt.eclipseprojects.io:443/mqtt','wss://mqtt.eclipseprojects.io/mqtt','wss://public.mqtthq.com:8084/mqtt'].map(u=>new Promise(r=>{ const t=Date.now(); const say=(...x)=>console.log(u,Date.now()-t,'ms',...x);
 const w=new WebSocket(u,'mqtt'); w.binaryType='arraybuffer'; w.onopen=()=>{say('open'); const id='fk'+Math.random().toString(36).slice(2); const b=[0,4,...E.encode('MQTT'),4,2,0,60,0,id.length,...E.encode(id)]; w.send(new Uint8Array([0x10,b.length,...b]));};
 w.onmessage=e=>{say('reply',[...new Uint8Array(e.data)].join(' ')); w.close();}; w.onerror=e=>say('error',e.message||e.error?.message||''); w.onclose=e=>{say('close',e.code,e.reason);r();}; setTimeout(()=>{say('timeout');r();},25000); })));
process.exit(0);

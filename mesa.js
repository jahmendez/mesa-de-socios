// La lista y el historial se conservan en el navegador anfitrión.
let mode='lobby', peer, room, channel, seats=new Map(), pending=null, occupied=[], raw=[], connected=false
const path=location.origin+location.pathname+'?v=4'
const cache='mesa.host.v2'
const sample=fragmentTest()
function fragmentTest(){return location.hash==='#prueba'}
const save=sample?sessionStorage:localStorage
const id=()=>crypto.randomUUID()
const fragment=new URLSearchParams(location.hash.slice(1))
const invite=fragment.get('mesa')
let defaults=''
if(fragment.has('crear')){
 try{defaults=atob(fragment.get('crear'))}catch{}
 history.replaceState(null,'',location.pathname)
}
function panel(title,body){
 $('identity').innerHTML=''
 $('app').innerHTML='<main id="login"><article><label>Mesa de socios · 6 perfiles</label><h1>'+title+'</h1>'+body+'</article></main>'
}
function lobby(){
 if(sample)defaults='Uno, Dos, Tres, Cuatro, Cinco, Seis'
 let saved=false
 try{saved=!!save[cache]}catch{}
 panel('¿Cómo vas a participar?', '<p>Si te invitaron, abre el enlace privado que te compartió quien organiza.</p>'+
 (saved?'<button class="primary" onclick="resume()">Reabrir mi mesa</button><hr>':'')+
 '<details '+(defaults||!saved?'open':'')+'><summary>Organizar una mesa</summary><p>El primer nombre facilita la reunión y prepara las propuestas. Mantén esta pantalla activa mientras participan los demás.</p><label for="names">Seis nombres separados por comas</label><input id="names" maxlength="240" value="'+esc(defaults)+'" placeholder="Nombre 1, Nombre 2, …"><button class="primary" onclick="createRoom()">Crear enlace privado</button></details><hr><small>Para conectar los dispositivos usamos PeerJS Cloud. El historial queda en este navegador. Cualquier persona con el enlace puede leer la reunión y elegir un nombre libre. Evita datos sensibles.</small><hr><button onclick="demo()">Probar sin conexión compartida</button>')
}
function createRoom(){
 let names=$('names').value.split(',').map(x=>x.trim())
 if(names.length!==6||names.some(n=>!n||n.length>36)||new Set(names.map(n=>n.toLowerCase())).size!==6)return note('Escribe seis nombres diferentes, de hasta 36 caracteres.')
 try{
 if(save[cache])return note('Reabre la mesa anterior para conservar su historial.')
 save[cache]=JSON.stringify({names,events:[],host:id(),secret:id()})
 resume()
 }catch{note('El navegador debe permitir almacenamiento local.')}
}
function useNames(names){raw=names;people=names.map(esc)}
function resume(){
 room=JSON.parse(save[cache]); useNames(room.names);events=room.events
 mode='host';me=0;topic=current();render();start()
}
function demo(){mode='demo';me=0;localSync()}
function localSync(kind='read',msg='',rev=0){
 try{
 events=JSON.parse(localStorage.mesaDemoV1||'[]')
 if(kind!=='read')record({kind,msg,topic,rev},me)
 if(!ready)topic=current()
 ready=true;render()
 }catch(e){note(e.message)}
}
function status(s){$('status').textContent=s}
function info(){
 if(mode==='demo')return '<p class="tag">Ejemplo en una sola pantalla · Sin conexión compartida</p>'
 if(mode==='host')return '<div class="row noPrint"><button onclick="copyLink()" '+(connected?'':'disabled')+'>Copiar enlace privado</button><small>'+ (seats.size+1)+'/6 presentes · Mantén abierta esta pantalla</small>'+(connected&&sample?'<a target="_blank" rel="noopener" href="'+path+'#mesa='+room.host+'.'+room.secret+'">Abrir participante de prueba</a>':'')+'</div><p></p>'
 return '<p class="tag">Tu perspectiva · '+people[me]+' · Visible para la mesa</p>'
}
async function copyLink(){
 const url=path+'#mesa='+room.host+'.'+room.secret
 try{await navigator.clipboard.writeText(url);note('Enlace copiado. Compártelo únicamente con tus socios.')}catch{prompt('Copia este enlace para los socios',url)}
}
function choose(){
 panel('¿Quién eres?', '<p>Elige tu nombre para compartir tu perspectiva. Los perfiles en uso están reservados.</p><label for="who">Tu nombre</label><select id="who" style="width:100%;margin-bottom:16px" onchange="if(this.value)channel.send({join:+this.value})"><option value="">Selecciona tu nombre</option>'+people.map((n,i)=>'<option value="'+i+'" '+(occupied.includes(i)?'disabled':'')+'>'+n+(occupied.includes(i)?' · En uso':'')+'</option>').join('')+'</select><small>La selección se basa en la confianza. No verifica tu identidad.</small>')
}
function leave(){
 if(mode==='demo'){location.reload();return}
 if(channel?.open)channel.send({leave:true})
 me=-1;draft={};view=0;pending=null;choose()
}
function merge(i){
 const a=last('answer',topic,i),box=$('proposal')
 if(!box||!a)return
 let line=(mode==='demo'?people:raw)[i]+': '+a.msg
 if(box.value.includes(line))return note('La aportación ya está en el borrador.')
 let value=[box.value,line].filter(Boolean).join('\n\n')
 if(value.length>3000)return note('Resume el borrador antes de añadir más texto.')
 $('editor'+topic).open=true;box.value=value;box.dispatchEvent(new Event('input'));box.focus()
}
function record(data,u){
 const {kind,topic:t,rev}=data,msg=String(data.msg||'').trim()
 if(!Number.isInteger(t)||!topics()[t]||!msg||msg.length>3000||!(u===0?['proposal','focus','meeting','topic','answer','vote','comment']:['answer','vote','comment']).includes(kind))throw Error('Intervención no válida.')
 const p=last('proposal',t)
 if(['proposal','vote'].includes(kind)&&(p?.id||0)!==rev)throw Error('Revisa la propuesta actual.')
 if(kind==='vote'&&(!p||agreed(p)||!['Apruebo','Pido cambios','Me abstengo'].includes(msg)))throw Error('Voto inválido o acuerdo cerrado.')
 const next=events.concat({kind,topic:t,rev,msg,user:u,id:events.length+1,at:Date.now()})
 if(mode==='host')save[cache]=JSON.stringify({...room,events:next})
 else localStorage.mesaDemoV1=JSON.stringify(next)
 events=next
 if(u===me){delete draft[kind+t];note('Guardado')}
}
function sync(kind,msg,rev=0){
 if(mode==='demo')return localSync(kind,msg,rev)
 const data={kind,msg,topic,rev}
 if(mode==='guest'){
 if(!connected||!channel.open||me<1)return note('Reconecta antes de enviar.')
 if(pending)return note('Espera la confirmación del envío anterior.')
 pending={...data,request:id()};channel.send({action:pending});status('Enviando…');return
 }
 try{record(data,0);broadcast()}catch(e){note(e.message)}
}
const waiting=new Set()
function broadcast(){
 for(let c of waiting)if(c.open)c.send({names:raw,occupied:[0,...seats.keys()]})
 for(let [i,c] of seats)if(c.open)c.send({events,user:i})
 render()
}
function accept(c){
 let u=-1,valid=false
 setTimeout(()=>{if(!valid)c.close()},15000)
 function release(){if(seats.get(u)===c)seats.delete(u);u=-1;waiting.delete(c)}
 c.on('close',()=>{release();broadcast()})
 c.on('error',()=>{release();broadcast()})
 c.on('data',d=>{
 if(!valid){if(d?.secret!==room.secret)return c.close();valid=true;waiting.add(c);return broadcast()}
 if(d?.leave){release();waiting.add(c);return broadcast()}
 if(Number.isInteger(d?.join)&&u===-1){
 if(d.join<1||d.join>5||seats.has(d.join)){c.send({error:'Ese perfil ya está en uso.'});return broadcast()}
 u=d.join;waiting.delete(c);seats.set(u,c);return broadcast()
 }
 if(u>0&&seats.get(u)===c&&d?.action){
 try{record(d.action,u);c.send({ack:d.action.request});broadcast()}catch(e){c.send({error:e.message})}
 }
 })
}
function disconnected(){
 connected=false;status('Sin conexión')
 if(mode==='guest'&&me<1)panel('Mesa sin conexión','<p>Pide a quien organiza que mantenga abierta la reunión. Prueba con otra red o usa la versión de Wi-Fi local.</p><button onclick="location.reload()">Reintentar</button>')
 else note('Sin conexión. Copia tus borradores y recarga para volver a entrar.')
}
// Use the same device's channel if the meeting is already open in another tab.
function localBridge(name){
 const bus=new BroadcastChannel('mesa-'+name),clients=new Map(),uid=id()
 function endpoint(key){
 const handlers={},c={open:true,on:(type,fn)=>handlers[type]=fn,
 send:data=>bus.postMessage({key,from:mode,data}),
 receive:d=>handlers.data?.(d),
 close:()=>{if(c.open){c.open=false;clients.delete(key);handlers.close?.()}}}
 clients.set(key,c);return c
 }
 window.addEventListener('pagehide',()=>{bus.postMessage({key:uid,from:mode,close:true});bus.close()})
 if(mode==='host'){
 bus.onmessage=({data:m})=>{
 if(m.from!=='guest')return
 if(m.probe){bus.postMessage({key:m.key,from:mode,ok:true});return}
 if(m.close)return clients.get(m.key)?.close()
 if(!clients.has(m.key))accept(endpoint(m.key))
 clients.get(m.key)?.receive(m.data)
 }
 return
 }
 return new Promise(resolve=>{
 let done=false
 const wait=setTimeout(()=>{done=true;resolve(null)},750)
 bus.onmessage=({data:m})=>{
 if(m.from!=='host')return
 if(m.close)return clients.get(uid)?.close()
 if(m.key!==uid)return
 if(m.ok&&!done){done=true;clearTimeout(wait);resolve(endpoint(uid))}
 else clients.get(uid)?.receive(m.data)
 }
 bus.postMessage({key:uid,from:mode,probe:true})
 })
}
async function start(){
 if(typeof BroadcastChannel!=='undefined'){
 if(mode==='host')localBridge(room.secret)
 else{
 const bridge=await localBridge(invite.split('.')[1])
 if(bridge){channel=bridge;listen();channel.send({secret:invite.split('.')[1]});return}
 }
 }
 status('Conectando…')
 const script=document.createElement('script')
 script.src='https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js'
 script.onerror=disconnected
 script.onload=()=>{
 peer=mode==='host'?new Peer(room.host,{debug:0}):new Peer({debug:0})
 peer.on('error',err=>{if(mode==='host'&&err.type==='peer-unavailable')return;disconnected();note('Conexión: '+err.type)})
 peer.on('disconnected',()=>{if(!peer.destroyed)peer.reconnect()})
 if(mode==='host')peer.on('connection',accept)
 peer.on('open',()=>{
 if(mode==='host'){connected=true;status('Mesa abierta');render();return}
 if(channel)return
 const [host,secret]=invite.split('.')
 channel=peer.connect(host,{reliable:true,serialization:'binary'})
 channel.on('open',()=>channel.send({secret}))
 listen()
 })
 }
 document.head.appendChild(script)
 setTimeout(()=>{if(!connected)disconnected()},30000)
}
function listen(){
 channel.on('close',disconnected);channel.on('error',disconnected)
 channel.on('data',d=>{
 if(d.names){useNames(d.names);occupied=d.occupied;connected=true;status(peer?'En línea':'Mismo navegador');if(me<1)choose()}
 if(d.error){pending=null;status('En línea');note(d.error)}
 if(pending&&d.ack===pending.request){delete draft[pending.kind+pending.topic];pending=null;status('En línea');note('Compartido con la mesa')}
 if(d.events){
 const entering=me<1;me=d.user;events=d.events
 if(entering)topic=current()
 render()
 }
 })
}
function boot(){
 if(!invite)return lobby()
 if(!/^[0-9a-f-]{36}\.[0-9a-f-]{36}$/.test(invite))return panel('Enlace incompleto','Pide el enlace completo a quien organiza.')
 mode='guest';me=-1;panel('Entrando a la mesa…','Estamos buscando la reunión.');start()
}
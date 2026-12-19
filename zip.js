/*
 * ZIP32 merger. Existing archive entries stay compressed and byte-for-byte
 * intact; new text documents are added as stored entries. No decompression,
 * extraction to disk, network or third-party dependency.
 */
function mergeZip(original, additions) {
  const input = original ? new Uint8Array(original) : new Uint8Array(22);
  const v = new DataView(input.buffer, input.byteOffset, input.byteLength);
  if (!original) v.setUint32(0, 0x06054b50, true);
  const u16 = (offset) => v.getUint16(offset, true);
  const u32 = (offset) => v.getUint32(offset, true);
  const MAX = 0xffffffff;
  const fail = msg => { throw new Error(msg); };
  if (input.length < 22) fail("Native download is not a complete ZIP.");
  let end = -1;
  for (let i=input.length-22; i>=Math.max(0,input.length-65557); i--) {
    if (u32(i)===0x06054b50 && i+22+u16(i+20)===input.length) { end=i;break; }
  }
  if (end<0) fail("ZIP central directory missing.");
  const count=u16(end+10), cdSize=u32(end+12), cdStart=u32(end+16);
  if (u16(end+4)||u16(end+6)||u16(end+8)!==count || count===65535 ||
      cdSize===MAX || cdStart===MAX || cdStart+cdSize!==end) fail("Unsupported split, ZIP64 or unusual ZIP.");
  let p=cdStart;
  const names=new Set();
  function checkName(name) {
    if (!name || /[\\\x00-\x1f]/.test(name) || /^(?:\/|[A-Za-z]:)/.test(name) ||
        name.split("/").some(part=>part===".." || part===".")) fail("Unsafe filename in archive.");
    const normalized=name.toLowerCase();
    if (names.has(normalized)) fail("Duplicate archive filename: "+name);
    names.add(normalized);
  }
  const decoder=new TextDecoder();
  for (let i=0; i<count; i++) {
    if (p+46>end || u32(p)!==0x02014b50) fail("Malformed central directory.");
    const n=u16(p+28), extra=u16(p+30), comment=u16(p+32), offset=u32(p+42);
    const last=p+46+n+extra+comment;
    if (last>end || offset+30>cdStart || u32(offset)!==0x04034b50 ||
        u32(p+20)===MAX || u32(p+24)===MAX || u16(p+34)!==0) fail("Unsupported or invalid ZIP entry.");
    const name=decoder.decode(input.subarray(p+46,p+46+n));
    checkName(name);
    // Reject symlinks and other non-regular Unix file types.
    const mode=(u32(p+38)>>>16)&0xf000;
    if (mode!==0 && mode!==0x8000 && mode!==0x4000) fail("Non-regular attachment entry.");
    p=last;
  }
  if(p!==end) fail("Invalid central directory size.");
  const crcTable=new Uint32Array(256);
  for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;crcTable[n]=c>>>0;}
  function crc(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0;}
  const encoder=new TextEncoder(), localParts=[], centralParts=[];
  let offset=cdStart, newCdSize=cdSize;
  for(const [name,text] of additions){
    checkName(name);
    const n=encoder.encode(name), bytes=typeof text==="string"?encoder.encode(text):new Uint8Array(text);
    if(n.length>65535 || bytes.byteLength>=MAX) fail("New entry too large.");
    const local=new Uint8Array(30+n.length), lv=new DataView(local.buffer), checksum=crc(bytes);
    lv.setUint32(0,0x04034b50,true); lv.setUint16(4,20,true);lv.setUint16(6,0x0800,true);
    lv.setUint16(12,33,true);lv.setUint32(14,checksum,true);lv.setUint32(18,bytes.length,true);
    lv.setUint32(22,bytes.length,true);lv.setUint16(26,n.length,true);local.set(n,30);
    const cd=new Uint8Array(46+n.length), cv=new DataView(cd.buffer);
    cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);
    cv.setUint16(8,0x0800,true);cv.setUint16(14,33,true);cv.setUint32(16,checksum,true);
    cv.setUint32(20,bytes.length,true);cv.setUint32(24,bytes.length,true);cv.setUint16(28,n.length,true);
    cv.setUint32(42,offset,true);cd.set(n,46);
    offset+=local.length+bytes.length;newCdSize+=cd.length;
    if(offset+newCdSize+22>=MAX)fail("Combined archive too large for ZIP32.");
    localParts.push(local,bytes);centralParts.push(cd);
  }
  const nTotal=count+additions.length;
  if(nTotal>=65535)fail("Too many ZIP entries.");
  const e=new Uint8Array(22), ev=new DataView(e.buffer);
  ev.setUint32(0,0x06054b50,true);ev.setUint16(8,nTotal,true);ev.setUint16(10,nTotal,true);
  ev.setUint32(12,newCdSize,true);ev.setUint32(16,offset,true);
  return {blob:new Blob([input.subarray(0,cdStart),...localParts,input.subarray(cdStart,end),...centralParts,e],{type:"application/zip"}), attachmentCount:count};
}

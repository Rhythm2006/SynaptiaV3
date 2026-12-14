// Detection, landmark alignment and recognition must see the same instant.
// Passing a live video to each step lets the head move between the crops.
function surface(){
  const canvas=document.createElement('canvas');
  return canvas.getContext('2d',{willReadFrequently:true,alpha:false});
}
function resize(ctx,w,h){
  if(ctx.canvas.width!==w || ctx.canvas.height!==h){
    ctx.canvas.width=w;
    ctx.canvas.height=h;
  }
}

export class FaceScanner {
  frame=surface();
  rotated=surface();
  direction=1;
  async scan(video,held,accept){
    const w=video.videoWidth, h=video.videoHeight;
    if(!w || !h) return [];
    resize(this.frame,w,h);
    this.frame.drawImage(video,0,0,w,h);
    const detect=ctx=>faceapi.detectAllFaces(ctx.canvas,new faceapi.TinyFaceDetectorOptions({
      inputSize:416,scoreThreshold:held ? .36 : .48
    })).withFaceLandmarks().withFaceDescriptors();
    const faces=await detect(this.frame);
    // Never rescue an ambiguous group or override a positive identity.
    if(faces.length>1 || !accept || (faces.length && accept(faces[0])!=='retry')) return faces;
    const anchor=faces[0]?.detection.box;
    const cx=anchor ? anchor.x+anchor.width/2 : w/2;
    const cy=anchor ? anchor.y+anchor.height/2 : h/2;
    const ctx=this.rotated;
    resize(ctx,w,h);
    for(const sign of [this.direction,-this.direction]){
      const angle=sign*Math.PI/3;
      ctx.fillRect(0,0,w,h);
      ctx.save();
      ctx.translate(w/2,h/2);
      ctx.rotate(angle);
      ctx.drawImage(this.frame.canvas,-cx,-cy);
      ctx.restore();
      const other=await detect(ctx);
      if(other.length>1) return other;
      if(!other.length || accept(other[0])!=='match') continue;
      const {x,y,width,height}=other[0].detection.box;
      const dx=x+width/2-w/2, dy=y+height/2-h/2;
      const px=cx+Math.cos(angle)*dx+Math.sin(angle)*dy;
      const py=cy-Math.sin(angle)*dx+Math.cos(angle)*dy;
      if(anchor && Math.hypot(px-cx,py-cy)>Math.max(width,anchor.width)*.65) continue;
      this.direction=sign;
      return [{descriptor:other[0].descriptor,detection:{
        score:other[0].detection.score,box:{x:px-width/2,y:py-height/2,width,height}
      }}];
    }
    return faces;
  }
}

// sim.c: smoke and fire, worked out once as a real moving gas, and turned into small film strips for the game
// (src/look/fx.js). Three strips: powder (a puff of gun smoke rolling out), blast (a fireball turning to smoke) and
// flame (a flame licking upwards, in a loop). Every picture of a strip is saved as grey layers: how the gas is lit
// from the right, left, above, below, the front and behind, how thick it is, and how hot.
//   gcc -O3 -march=native -fopenmp sim.c -o sim -lm && ./sim powder out/      (bake.py does it all)
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#define N 96
#define M 192
#define FR 64
#define I(x,y,z) ((x)+N*((y)+N*(z)))
#define ALL for(int z=0;z<N;z++)for(int y=0;y<N;y++)for(int x=0;x<N;x++)
typedef float G[N*N*N];
static G u,v,w,d,T,cx,cy,cz,p,q,a,b,c,ox,oy,oz,om,srcd;
static float cl(float x,float lo,float hi){return x<lo?lo:x>hi?hi:x;}
static float sst(float a,float b,float x){x=cl((x-a)/(b-a),0,1);return x*x*(3-2*x);}
static unsigned hs(int x,int y,int z){unsigned h=x*374761393u+y*668265263u+z*2147483647u*3u+z*1274126177u;h=(h^(h>>13))*1274126177u;return h^(h>>16);}
static float rn(int x,int y,int z){return (hs(x,y,z)&0xffff)/65535.f;}
static float noise(float x,float y,float z){int i=floorf(x),j=floorf(y),k=floorf(z);x-=i;y-=j;z-=k;x=x*x*x*(x*(x*6-15)+10);y=y*y*y*(y*(y*6-15)+10);z=z*z*z*(z*(z*6-15)+10);
  float r=0;for(int c=0;c<8;c++){int ix=c&1,iy=c>>1&1,iz=c>>2;r+=(ix?x:1-x)*(iy?y:1-y)*(iz?z:1-z)*rn(i+ix,j+iy,k+iz);}return r;}
static float fbm(float x,float y,float z,int o){float s=0,a=.5,t=0;for(int i=0;i<o;i++){s+=a*noise(x,y,z);t+=a;a*=.55;x=x*2.03+17.1;y=y*2.03+9.2;z=z*2.03+4.7;}return s/t;}
static float smp(const float*f,float x,float y,float z){x=cl(x,0,N-1.001f);y=cl(y,0,N-1.001f);z=cl(z,0,N-1.001f);int i=x,j=y,k=z;x-=i;y-=j;z-=k;const float*g=f+I(i,j,k);
  return ((g[0]*(1-x)+g[1]*x)*(1-y)+(g[N]*(1-x)+g[N+1]*x)*y)*(1-z)+((g[N*N]*(1-x)+g[N*N+1]*x)*(1-y)+(g[N*N+N]*(1-x)+g[N*N+N+1]*x)*y)*z;}
static float cub(const float*f,float x,float y,float z){ // softer than straight lines between the cells
  int i=floorf(x),j=floorf(y),k=floorf(z);float r=0,wx[4],wy[4],wz[4];float t[3]={x-i,y-j,z-k};float*W[3]={wx,wy,wz};
  for(int n=0;n<3;n++){float s=t[n];W[n][0]=(1-s)*(1-s)*(1-s)/6;W[n][1]=(3*s*s*s-6*s*s+4)/6;W[n][2]=(-3*s*s*s+3*s*s+3*s+1)/6;W[n][3]=s*s*s/6;}
  for(int n=0;n<4;n++)for(int m=0;m<4;m++)for(int l=0;l<4;l++){int X=i+l-1,Y=j+m-1,Z=k+n-1;X=X<0?0:X>=N?N-1:X;Y=Y<0?0:Y>=N?N-1:Y;Z=Z<0?0:Z>=N?N-1:Z;r+=wx[l]*wy[m]*wz[n]*f[I(X,Y,Z)];}return r;}
// carry a field along with the wind, keeping its edges crisp (there and back, and correct for what got lost)
static void carry(float*f,float dt,int sharp){
  #pragma omp parallel for collapse(2)
  ALL{int i=I(x,y,z);a[i]=smp(f,x-u[i]*dt,y-v[i]*dt,z-w[i]*dt);}
  if(!sharp){memcpy(f,a,sizeof(G));return;}
  #pragma omp parallel for collapse(2)
  ALL{int i=I(x,y,z);b[i]=smp(a,x+u[i]*dt,y+v[i]*dt,z+w[i]*dt);}
  #pragma omp parallel for collapse(2)
  ALL{int i=I(x,y,z);float X=cl(x-u[i]*dt,0,N-1.001f),Y=cl(y-v[i]*dt,0,N-1.001f),Z=cl(z-w[i]*dt,0,N-1.001f);const float*g=f+I((int)X,(int)Y,(int)Z);
    float lo=1e9,hi=-1e9;int o[8]={0,1,N,N+1,N*N,N*N+1,N*N+N,N*N+N+1};for(int k=0;k<8;k++){if(g[o[k]]<lo)lo=g[o[k]];if(g[o[k]]>hi)hi=g[o[k]];}
    c[i]=cl(a[i]+.5f*(f[i]-b[i]),lo,hi);}
  memcpy(f,c,sizeof(G));}
static void still(int it){ // make the wind swirl instead of piling up: solve for the pressure
  #pragma omp parallel for collapse(2)
  for(int z=1;z<N-1;z++)for(int y=1;y<N-1;y++)for(int x=1;x<N-1;x++){int i=I(x,y,z);q[i]=.5f*(u[i+1]-u[i-1]+v[i+N]-v[i-N]+w[i+N*N]-w[i-N*N])-srcd[i];}
  for(int k=0;k<it;k++)for(int col=0;col<2;col++){
    #pragma omp parallel for
    for(int z=1;z<N-1;z++)for(int y=1;y<N-1;y++)for(int x=1+((z+y+col)&1);x<N-1;x+=2){int i=I(x,y,z);
      float r=(p[i+1]+p[i-1]+p[i+N]+p[i-N]+p[i+N*N]+p[i-N*N]-q[i])/6.f;p[i]+=1.7f*(r-p[i]);}}
  #pragma omp parallel for collapse(2)
  for(int z=1;z<N-1;z++)for(int y=1;y<N-1;y++)for(int x=1;x<N-1;x++){int i=I(x,y,z);u[i]-=.5f*(p[i+1]-p[i-1]);v[i]-=.5f*(p[i+N]-p[i-N]);w[i]-=.5f*(p[i+N*N]-p[i-N*N]);}}
static void swirl(float e,float dt){ // give back the small curls that get lost
  #pragma omp parallel for collapse(2)
  for(int z=1;z<N-1;z++)for(int y=1;y<N-1;y++)for(int x=1;x<N-1;x++){int i=I(x,y,z);
    ox[i]=.5f*(w[i+N]-w[i-N]-v[i+N*N]+v[i-N*N]);oy[i]=.5f*(u[i+N*N]-u[i-N*N]-w[i+1]+w[i-1]);oz[i]=.5f*(v[i+1]-v[i-1]-u[i+N]+u[i-N]);om[i]=sqrtf(ox[i]*ox[i]+oy[i]*oy[i]+oz[i]*oz[i]);}
  #pragma omp parallel for collapse(2)
  for(int z=2;z<N-2;z++)for(int y=2;y<N-2;y++)for(int x=2;x<N-2;x++){int i=I(x,y,z);float gx=om[i+1]-om[i-1],gy=om[i+N]-om[i-N],gz=om[i+N*N]-om[i-N*N],l=sqrtf(gx*gx+gy*gy+gz*gz)+1e-5f;gx/=l;gy/=l;gz/=l;
    float k=e*dt*cl(d[i]*3,0,1);u[i]+=k*(gy*oz[i]-gz*oy[i]);v[i]+=k*(gz*ox[i]-gx*oz[i]);w[i]+=k*(gx*oy[i]-gy*ox[i]);}}
static float D[M*M*M],H[M*M*M],L[6][M*M*M];
static unsigned char out[8][M*M*FR];
static float fl[64][M*M];
int main(int n,char**A){
  const char*what=A[1];int blast=!strcmp(what,"blast"),flame=!strcmp(what,"flame"),sub=blast?3:flame?2:3,frames=flame?48:FR,warm=flame?70:0;
  float dt=1,zoom=0,midx=N/2.f,midy=N/2.f,midz=N/2.f;
  ALL{int i=I(x,y,z);float X=(x-N/2.f)/N,Y=(y-N/2.f)/N,Z=(z-N/2.f)/N;if(blast)Y+=.2f;cx[i]=x;cy[i]=y;cz[i]=z;
    float r=sqrtf(X*X+Y*Y+Z*Z)+(fbm(x*.10f,y*.10f,z*.10f,3)-.5f)*(blast?.15f:.17f);
    if(!flame){d[i]=blast?sst(.1f,.062f,r):sst(.098f,.06f,r);T[i]=blast?d[i]:0;
      float s=blast?1.3f:1.25f,k=sst(.26f,.06f,r); // a first shove, all ways at once, uneven
      u[i]=k*s*(4*(fbm(x*.11f+31,y*.11f,z*.11f,3)-.5f)+X*11);v[i]=k*s*(4*(fbm(x*.11f,y*.11f+57,z*.11f,3)-.5f)+Y*11);w[i]=k*s*(4*(fbm(x*.11f,y*.11f,z*.11f+83,3)-.5f)+Z*11);}}
  for(int f=-warm;f<frames;f++){
    for(int s=0;s<sub;s++){int step=f*sub+s;float t=step/(float)(frames*sub);
      // hot gas swells, so the wind blows out of it at first
      #pragma omp parallel for collapse(2)
      ALL{int i=I(x,y,z);srcd[i]=flame?0:d[i]*(blast?.16f:.085f)*expf(-step*(blast?.10f:.07f));
        if(flame){float X=(x-N/2.f)/N,Z=(z-N/2.f)/N,Y=y/(float)N,r=sqrtf(X*X+Z*Z);float nn=fbm(x*.11f,step*.13f,z*.11f,2);
          float k=sst(.17f,.06f,r+(nn-.5f)*.16f)*sst(1.f,.5f,(r/.17f)*(r/.17f)+(Y-.085f)*(Y-.085f)*900);if(k>0){T[i]=T[i]>k?T[i]:k;d[i]=d[i]>k?d[i]:k;}
          cy[i]=k>.2f?y+step*1.2f:cy[i];
          u[i]+=(fbm(x*.09f,y*.09f-step*.1f,z*.09f,2)-.5f)*.30f*(d[i]>.02f);w[i]+=(fbm(x*.09f+40,y*.09f-step*.1f,z*.09f,2)-.5f)*.30f*(d[i]>.02f);}
        v[i]+=dt*(flame?.20f*T[i]:blast?.062f*T[i]+.004f*d[i]:.006f*d[i]);}
      swirl(flame?.35f:blast?.55f:.6f,dt);
      still(30);
      carry(d,dt,1);carry(T,dt,1);carry(cx,dt,0);carry(cy,dt,0);carry(cz,dt,0);
      memcpy(ox,u,sizeof(G));memcpy(oy,v,sizeof(G));memcpy(oz,w,sizeof(G)); // all three ride the same wind
      #pragma omp parallel for collapse(2)
      ALL{int i=I(x,y,z);float X=x-ox[i]*dt,Y=y-oy[i]*dt,Z=z-oz[i]*dt;u[i]=smp(ox,X,Y,Z)*.996f;v[i]=smp(oy,X,Y,Z)*.996f;w[i]=smp(oz,X,Y,Z)*.996f;
        int e=x<4||y<4||z<4||x>N-5||y>N-5||z>N-5;
        if(flame){T[i]=cl(T[i]-.011f-.03f*T[i]*T[i]*T[i],0,2);d[i]=T[i];if(y>N-6)d[i]=T[i]=0;}
        else{d[i]=cl(d[i]*(blast?.999f:.9985f)-(blast?.0006f:.0008f)*(t>.3f),0,2);T[i]=cl(T[i]*.982f-.004f-.03f*T[i]*T[i]*T[i],0,2);}
        if(e&&!flame)d[i]*=.8f;}
    }
    if(f<0)continue;
    // how big it has grown and where its middle is, so every picture fills its square
    double sx=0,sy=0,sz=0,sm=0;ALL{float k=d[I(x,y,z)];if(k>.02f){sx+=k*x;sy+=k*y;sz+=k*z;sm+=k;}}
    if(!flame){sx/=sm;sy/=sm;sz/=sm;int hist[N]={0};long tot=0;ALL if(d[I(x,y,z)]>.05f){int r=sqrtf((x-sx)*(x-sx)+(y-sy)*(y-sy)+(z-sz)*(z-sz));if(r<N){hist[r]++;tot++;}}
      long acc=0;int r=0;while(r<N-1&&acc<tot*.985)acc+=hist[r++];float want=(r+2)*1.12f;zoom=zoom?zoom+(want-zoom)*.35f:want;midx+=(sx-midx)*(f?.4f:1);midy+=(sy-midy)*(f?.4f:1);midz+=(sz-midz)*(f?.4f:1);}
    else{zoom=N*.42f;midy=N*.40f;}
    float age=f/(float)frames,cell=2*zoom/M,ext=(flame?.35f:blast?.7f:.62f)*cell;
    #pragma omp parallel for collapse(2) schedule(dynamic,8)
    for(int z=0;z<M;z++)for(int y=0;y<M;y++)for(int x=0;x<M;x++){int i=x+M*(y+M*z);
      float X=midx+(x+.5f-M/2)*cell,Y=midy+(y+.5f-M/2)*cell,Z=midz+(z+.5f-M/2)*cell;
      if(X<1||Y<1||Z<1||X>N-2||Y>N-2||Z>N-2){D[i]=H[i]=0;continue;}
      float dd=cub(d,X,Y,Z);if(dd<.008f){D[i]=H[i]=0;continue;}
      // fine curls finer than the cells, riding along with the gas
      float gx=smp(cx,X,Y,Z),gy=smp(cy,X,Y,Z),gz=smp(cz,X,Y,Z),sc=flame?.17f:.36f;
      float k=fbm(gx*sc*.6f+X*.05f,gy*sc*(flame?.35f:.6f)+Y*.05f,gz*sc*.6f+Z*.05f,5);k=1-fabsf(k*2-1)*1.0f; // billows
      float e=flame?dd-(1-k)*.12f:dd-(1-k)*(.36f+.06f*age)*(1.25f-cl(dd,0,1));
      D[i]=flame?cl(e,0,2):sst(.0f,.5f+.25f*age,e)*(.35f+.65f*cl(dd*1.4f,0,1));H[i]=cl(smp(T,X,Y,Z)*(.55f+.9f*k)-(flame?.04f:.02f),0,2);
      // round off at the square's edge
      float R=sqrtf((x-M/2.f)*(x-M/2.f)+(y-M/2.f)*(y-M/2.f)+(z-M/2.f)*(z-M/2.f))/(M/2);if(!flame)D[i]*=sst(1.f,.84f,R);}
    if(!flame){
      #define SWEEP(k,A1,A2,ix) _Pragma("omp parallel for") for(int A1=0;A1<M;A1++)for(int A2=0;A2<M;A2++){float t=0;for(int s=0;s<M;s++){int i=ix;t+=D[i]*ext*.5f;L[k][i]=.66f*expf(-t*1.15f)+.34f*expf(-t*.22f);t+=D[i]*ext*.5f;}}
      SWEEP(0,z,y,(M-1-s)+M*(y+M*z)) SWEEP(1,z,y,s+M*(y+M*z)) SWEEP(2,z,x,x+M*((M-1-s)+M*z)) SWEEP(3,z,x,x+M*(s+M*z)) SWEEP(4,y,x,x+M*(y+M*(M-1-s))) SWEEP(5,y,x,x+M*(y+M*s))
    }
    #pragma omp parallel for
    for(int y=0;y<M;y++)for(int x=0;x<M;x++){float Tv=1,s[6]={0},hh=0,wsum=0;
      for(int z=M-1;z>=0;z--){int i=x+M*(y+M*z);if(D[i]<=0&&H[i]<=0)continue;float al=1-expf(-D[i]*ext),ww=Tv*al;for(int k=0;k<6;k++)s[k]+=ww*L[k][i];wsum+=ww;
        hh+=Tv*(flame?H[i]*H[i]*cell*.16f:0);if(!flame)hh+=ww*H[i];Tv*=1-al;}
      int row=(M-1-y);
      if(flame){fl[f][row*M+x]=1-expf(-hh*3.2f);continue;}
      for(int k=0;k<6;k++)out[k][f*M*M+row*M+x]=wsum>1e-4f?cl(s[k]/wsum,0,1)*255+.5f:0;
      out[6][f*M*M+row*M+x]=cl(1-Tv,0,1)*255+.5f;out[7][f*M*M+row*M+x]=wsum>1e-4f?cl(hh/wsum*.8f,0,1)*255+.5f:0;}
    fprintf(stderr,"%s %d zoom %.1f mass %.0f\n",what,f,zoom,sm);
  }
  char name[256];sprintf(name,"%s/%s.raw",A[2],what);FILE*o=fopen(name,"wb");
  if(flame){static unsigned char g[M*M];for(int f=0;f<32;f++){float k=f<16?(f+1)/17.f:1; // the first half melts in from the end, so it loops
      for(int i=0;i<M*M;i++){float t=k*fl[f][i]+(1-k)*(f<16?fl[f+32][i]:0);g[i]=cl(t,0,1)*255+.5f;}fwrite(g,1,M*M,o);}}
  else for(int k=0;k<8;k++)fwrite(out[k],1,sizeof out[k],o);
  fclose(o);return 0;}

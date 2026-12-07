import {materialAsset} from './surfaces';
import * as THREE from 'three';

type Cluster = [x:number,y:number,heading:number,length:number,pitch:number];

type Species = {
  texture:string; width:number; arch:number; fold:number; roughness:number;
  spread:number; leaves:number; clusters:Cluster[];
};

// Roots follow pockets of the photographed canopy. The deeper rosettes
// sit outside the central lettering area, with low trailing leaves inside.
const species:Species[]=[
  {texture:'fern',width:2/3,arch:.32,fold:.34,roughness:.78,spread:43,leaves:3,clusters:[
    [-2.78,1.53,55,.63,12],[.50,1.80,-17,.61,16],[-2.76,-.55,118,.70,19],
    [-1.32,-1.70,-155,.77,22],[-1.72,.46,-122,.61,42],[1.65,-.88,38,.69,35]
  ]},
  {texture:'pothos',width:.75,arch:.23,fold:.38,roughness:.54,spread:63,leaves:3,clusters:[
    [-1.75,1.82,12,.49,24],[2.77,.91,-83,.58,21],[-.92,1.48,151,.57,38],
    [2.18,.24,-152,.57,48],[-2.21,-1.25,144,.52,39],[.24,-1.33,151,.42,23],
    [-.25,.14,-137,.30,12]
  ]},
  {texture:'bromeliad',width:.3125,arch:.33,fold:.68,roughness:.67,spread:59,leaves:6,clusters:[
    [2.73,-1.34,-128,.62,25],[1.14,-1.78,164,.54,23],[1.38,1.44,-32,.78,44],
    [-2.06,.92,54,.59,52],[-1.59,-.71,113,.60,43],[.60,.88,18,.35,16]
  ]}
];

function leafClusterMesh(plant:Species){
  const geometry=new THREE.PlaneGeometry(plant.width,1,6,12);
  const positions=geometry.attributes.position;
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),t=positions.getY(i)+.5;
    const arch=Math.sin(Math.PI*t);
    positions.setXYZ(i,x+.065*t*t,t,plant.arch*arch+.13*t-plant.fold*Math.abs(x)*arch);
  }
  geometry.computeVertexNormals();
  const map=new THREE.TextureLoader().load(materialAsset(plant.texture+'.webp'));
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  const material=new THREE.MeshStandardMaterial({
    map,side:THREE.DoubleSide,alphaTest:.45,roughness:plant.roughness
  });
  const leaves=new THREE.InstancedMesh(geometry,material,plant.clusters.length*plant.leaves);
  const stem=new THREE.Object3D();
  const tint=new THREE.Color();
  const radians=THREE.MathUtils.degToRad;
  plant.clusters.forEach(([x,y,heading,length,pitch],i)=>{
    for(let j=0;j<plant.leaves;j++){
      const index=i*plant.leaves+j;
      const phase=index*2.39996;
      const size=length*(.84+.16*Math.cos(phase));
      const angle=heading+(j-(plant.leaves-1)/2)*plant.spread+8*Math.sin(phase);
      stem.position.set(x,y,-.012);
      stem.rotation.set(radians(pitch+14*Math.sin(phase)),.46*Math.cos(phase),radians(angle),'ZXY');
      stem.scale.set(size*(.94+.10*Math.sin(phase)),size,size);
      stem.updateMatrix();
      leaves.setMatrixAt(index,stem.matrix);
      leaves.setColorAt(index,tint.setRGB(.84+.09*Math.sin(phase),.91,.80));
    }
  });
  leaves.castShadow=leaves.receiveShadow=true;
  return leaves;
}

export function plantFronds(){
  const foliage=new THREE.Group();
  for(const plant of species)foliage.add(leafClusterMesh(plant));
  return foliage;
}

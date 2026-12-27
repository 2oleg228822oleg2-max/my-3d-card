// @ts-nocheck
import * as THREE from 'three'
import { useEffect, useRef, useState } from 'react'
import { Canvas, extend, useThree, useFrame } from '@react-three/fiber'
import {
  useGLTF,
  Environment,
  Lightformer,
  useTexture,
} from '@react-three/drei'
import {
  BallCollider,
  CuboidCollider,
  Physics,
  RigidBody,
  useRopeJoint,
  useSphericalJoint,
} from '@react-three/rapier'
import { MeshLineGeometry, MeshLineMaterial } from 'meshline'

extend({ MeshLineGeometry, MeshLineMaterial })
useGLTF.preload('tag.glb')
useTexture.preload('wire.png')
useTexture.preload('photo.webp')

export default function App() {
  return (
    <Canvas camera={{ position: [0, 0, 13], fov: 25 }}>
      <ambientLight intensity={Math.PI} />
      <Physics interpolate gravity={[0, -40, 0]} timeStep={1 / 60}>
        <Band />
      </Physics>
      <Environment background blur={0.75}>
        <color attach="background" args={['black']} />
        <Lightformer
          intensity={2}
          color="white"
          position={[0, -1, 5]}
          rotation={[0, 0, Math.PI / 3]}
          scale={[100, 0.1, 1]}
        />
        <Lightformer
          intensity={3}
          color="white"
          position={[-1, -1, 1]}
          rotation={[0, 0, Math.PI / 3]}
          scale={[100, 0.1, 1]}
        />
        <Lightformer
          intensity={3}
          color="white"
          position={[1, 1, 1]}
          rotation={[0, 0, Math.PI / 3]}
          scale={[100, 0.1, 1]}
        />
        <Lightformer
          intensity={10}
          color="white"
          position={[-10, 0, 14]}
          rotation={[0, Math.PI / 2, Math.PI / 3]}
          scale={[100, 10, 1]}
        />
      </Environment>
    </Canvas>
  )
}


// Two-sided UV atlas, preserving the original card mesh and all physical joints.
function configureCard(geometry, photo, strap) {
  if (!geometry.userData.minchikUV) {
    const position = geometry.attributes.position
    const normal = geometry.attributes.normal
    const uv = geometry.attributes.uv
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
      const nz = normal.getZ(i)
      const front = nz > 0.1 || (Math.abs(nz) <= 0.1 && z >= 0.00335)
      const u = (x + 0.358209) / 0.716418
      const v = (1.02290523 - y) / 1.00000012
      uv.setXY(i, front ? 0.005 + 0.49 * u : 0.505 + 0.49 * (1 - u), 0.005 + 0.99 * v)
    }
    uv.needsUpdate = true
    geometry.userData.minchikUV = true
  }
  if (!photo.userData.minchikAtlas) {
    const source = photo.image
    const cvs = document.createElement('canvas')
    cvs.width = 1440
    cvs.height = 1000
    const ctx = cvs.getContext('2d')
    ctx.fillStyle = '#151515'
    ctx.fillRect(0, 0, 720, 1000)
    const scale = Math.min(690 / source.width, 895 / source.height)
    const dw = source.width * scale, dh = source.height * scale
    ctx.drawImage(source, (720 - dw) / 2, 100 + (895 - dh) / 2, dw, dh)
    ctx.fillStyle = '#a51920'
    ctx.fillRect(720, 0, 720, 1000)
    ctx.fillStyle = '#f4cf67'
    ctx.font = '400 440px "DejaVu Sans", "Segoe UI Symbol", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('☭', 1080, 505)
    photo.image = cvs
    photo.flipY = false
    photo.colorSpace = THREE.SRGBColorSpace
    photo.repeat.set(1, 1)
    photo.offset.set(0, 0)
    photo.needsUpdate = true
    photo.userData.minchikAtlas = true
  }
  if (!strap.userData.minchikLabel) {
    const cvs = document.createElement('canvas')
    cvs.width = 1024
    cvs.height = 248
    const ctx = cvs.getContext('2d')
    ctx.fillStyle = '#141414'
    ctx.fillRect(0, 0, 1024, 248)
    ctx.fillStyle = '#fafafa'
    ctx.font = 'bold 155px Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('МИНЧИК', 512, 124, 950)
    strap.image = cvs
    strap.colorSpace = THREE.SRGBColorSpace
    strap.needsUpdate = true
    strap.userData.minchikLabel = true
  }
}

function Band({ maxSpeed = 50, minSpeed = 10 }) {
  const band = useRef(),
    fixed = useRef(),
    j1 = useRef(),
    j2 = useRef(),
    j3 = useRef(),
    card = useRef()

  const vec = new THREE.Vector3(),
    ang = new THREE.Vector3(),
    rot = new THREE.Vector3(),
    dir = new THREE.Vector3()

  const segmentProps = {
    type: 'dynamic',
    canSleep: true,
    colliders: false,
    angularDamping: 2,
    linearDamping: 2,
  }

  const { nodes, materials } = useGLTF('tag.glb')
  const texture = useTexture('wire.png')
  const photoTexture = useTexture('photo.webp')
  configureCard(nodes.card.geometry, photoTexture, texture)

  const { width, height } = useThree((state) => state.size)
  const [curve] = useState(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(),
        new THREE.Vector3(),
        new THREE.Vector3(),
        new THREE.Vector3(),
      ])
  )
  const [dragged, drag] = useState(false)
  const [hovered, hover] = useState(false)

  useRopeJoint(fixed, j1, [[0, 0, 0], [0, 0, 0], 1])
  useRopeJoint(j1, j2, [[0, 0, 0], [0, 0, 0], 1])
  useRopeJoint(j2, j3, [[0, 0, 0], [0, 0, 0], 1])
  useSphericalJoint(j3, card, [
    [0, 0, 0],
    [0, 1.45, 0],
  ])

  useEffect(() => {
    if (hovered) {
      document.body.style.cursor = dragged ? 'grabbing' : 'grab'
      return () => void (document.body.style.cursor = 'auto')
    }
  }, [hovered, dragged])

  useFrame((state, delta) => {
    if (dragged) {
      vec.set(state.pointer.x, state.pointer.y, 0.5).unproject(state.camera)
      dir.copy(vec).sub(state.camera.position).normalize()
      vec.add(dir.multiplyScalar(state.camera.position.length()))
      ;[card, j1, j2, j3, fixed].forEach((ref) => ref.current?.wakeUp())
      card.current?.setNextKinematicTranslation({
        x: vec.x - dragged.x,
        y: vec.y - dragged.y,
        z: vec.z - dragged.z,
      })
    }
    if (fixed.current) {
      // Fix most of the jitter when over pulling the card
      ;[j1, j2].forEach((ref) => {
        if (!ref.current.lerped)
          ref.current.lerped = new THREE.Vector3().copy(
            ref.current.translation()
          )
        const clampedDistance = Math.max(
          0.1,
          Math.min(1, ref.current.lerped.distanceTo(ref.current.translation()))
        )
        ref.current.lerped.lerp(
          ref.current.translation(),
          delta * (minSpeed + clampedDistance * (maxSpeed - minSpeed))
        )
      })
      // Calculate catmul curve
      curve.points[0].copy(j3.current.translation())
      curve.points[1].copy(j2.current.lerped)
      curve.points[2].copy(j1.current.lerped)
      curve.points[3].copy(fixed.current.translation())
      band.current.geometry.setPoints(curve.getPoints(32))
      // Tilt it back towards the screen
      ang.copy(card.current.angvel())
      rot.copy(card.current.rotation())
      card.current.setAngvel({ x: ang.x, y: ang.y - rot.y * 0.25, z: ang.z })
    }
  })

  curve.curveType = 'chordal'
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping

  return (
    <>
      <group position={[0, 4, 0]}>
        <RigidBody ref={fixed} {...segmentProps} type="fixed" />
        <RigidBody position={[0.5, 0, 0]} ref={j1} {...segmentProps}>
          <BallCollider args={[0.1]} />
        </RigidBody>
        <RigidBody position={[1, 0, 0]} ref={j2} {...segmentProps}>
          <BallCollider args={[0.1]} />
        </RigidBody>
        <RigidBody position={[1.5, 0, 0]} ref={j3} {...segmentProps}>
          <BallCollider args={[0.1]} />
        </RigidBody>
        <RigidBody
          position={[2, 0, 0]}
          ref={card}
          {...segmentProps}
          type={dragged ? 'kinematicPosition' : 'dynamic'}
        >
          <CuboidCollider args={[0.8, 1.125, 0.01]} />
          <group
            scale={2.25}
            position={[0, -1.2, -0.05]}
            onDoubleClick={() => {
              const body = card.current
              if (body) {
                const q = body.rotation()
                body.setRotation({ x: -q.z, y: q.w, z: q.x, w: -q.y }, true)
                body.setAngvel({ x: 0, y: 0, z: 0 }, true)
              }
            }}
            onPointerOver={() => hover(true)}
            onPointerOut={() => hover(false)}
            onPointerUp={(e) => (
              e.target.releasePointerCapture(e.pointerId), drag(false)
            )}
            onPointerDown={(e) => (
              e.target.setPointerCapture(e.pointerId),
              drag(
                new THREE.Vector3()
                  .copy(e.point)
                  .sub(vec.copy(card.current.translation()))
              )
            )}
          >
            <mesh geometry={nodes.card.geometry}>
              <meshPhysicalMaterial
                map={photoTexture}
                map-anisotropy={16}
                clearcoat={0.65}
                clearcoatRoughness={0.2}
                roughness={0.48}
                metalness={0.05}
              />
            </mesh>
            <mesh
              geometry={nodes.clip.geometry}
              material={materials.metal}
              material-roughness={0.3}
            />
            <mesh geometry={nodes.clamp.geometry} material={materials.metal} />
          </group>
        </RigidBody>
      </group>
      <mesh ref={band}>
        <meshLineGeometry />
        <meshLineMaterial
          color="white"
          depthTest={false}
          resolution={[width, height]}
          useMap
          repeat={[3, 1]}
          lineWidth={1}
          map={texture}
        />
      </mesh>
    </>
  )
}

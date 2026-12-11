/**
 * @file spatialSceneEngine.constants.ts
 * @description SpatialSceneEngine constants.
 */
import * as THREE from "three";

export const KEYBOARD_PAN_SPEED = 8.5;
export const KEYBOARD_ORBIT_SPEED = 1.45;
export const MAX_SHADOW_NODE_COUNT = 28;

export const _horizontalPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
export const _verticalPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
export const _verticalNormal = new THREE.Vector3();
export const _planeOrigin = new THREE.Vector3();
export const _raycaster = new THREE.Raycaster();
export const _ndc = new THREE.Vector2();
export const _hitPoint = new THREE.Vector3();
export const _forwardVec = new THREE.Vector3();
export const _rightVec = new THREE.Vector3();
export const _moveVec = new THREE.Vector3();
export const _offsetVec = new THREE.Vector3();
export const _upAxis = new THREE.Vector3(0, 1, 0);

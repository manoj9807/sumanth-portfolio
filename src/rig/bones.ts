/** Body bones we pose, keyed by friendly name → node name in the samurai model (3ds Max CAT rig). */
export const BONE_NAMES = {
  pelvis: 'CATRigHub001_01',
  spine1: 'CATRigSpine1_011',
  spine2: 'CATRigSpine2_012',
  chest: 'CATRigHub002_013',
  neck1: 'CATRigSpine1_014',
  neck2: 'CATRigSpine2_00',
  head: 'CATRigHub003_015',
  lClavicle: 'CATRigLArmCollarbone_022',
  lUpperArm: 'CATRigLArm1_023',
  lForearm: 'CATRigLArm2_024',
  lHand: 'CATRigLArmPalm_025',
  rClavicle: 'CATRigRArmCollarbone_042',
  rUpperArm: 'CATRigRArm1_043',
  rForearm: 'CATRigRArm2_044',
  rHand: 'CATRigRArmPalm_045',
  lThigh: 'CATRigLLeg1_02',
  lCalf: 'CATRigLLeg2_03',
  lFoot: 'CATRigLLegAnkle_04',
  rThigh: 'CATRigRLeg1_06',
  rCalf: 'CATRigRLeg2_07',
  rFoot: 'CATRigRLegAnkle_08',
} as const;

export type BoneKey = keyof typeof BONE_NAMES;

/** Rigid props: each is 100 % skinned to one bone. The sword hangs off the left palm, the scabbard off the right. */
export const PROP_BONES = {
  sword: 'Katana_02_041',
  scabbard: 'Katana_01_061',
} as const;

export type PropBoneKey = keyof typeof PROP_BONES;

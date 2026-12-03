import { MatSensorSampler } from '../scene/MatSensorSampler';
import { RapierPhysicsWorld } from './RapierPhysicsWorld';

/**
 * One shared physics world + optical mat sampler for the whole app, so the
 * 3D viewport, the Python bridge and the attachment/base panels all drive and
 * read the very same rigid-body simulation.
 */
export const sharedSampler = new MatSensorSampler();
export const sharedPhysics = new RapierPhysicsWorld(sharedSampler);

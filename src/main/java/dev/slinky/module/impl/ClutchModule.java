package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.RecoveredMath;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.action.ActionAccess;
import dev.slinky.client.action.ActionConstants;
import dev.slinky.client.numeric.DoubleNumeric;
import dev.slinky.client.numeric.NumericServices;
import dev.slinky.client.placement.PlacementFrame;
import dev.slinky.client.placement.PlacementGeometry;
import dev.slinky.client.placement.PlacementSelection;
import dev.slinky.client.rotation.RecoveredRandom;
import dev.slinky.client.rotation.RotationMath;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import dev.slinky.module.ModuleManager;
import net.minecraft.util.AxisAlignedBB;
import net.minecraft.util.BlockPos;
import net.minecraft.util.MovingObjectPosition;
import net.minecraft.util.Vec3;

public strictfp final class ClutchModule
extends EvidenceModule {
    private final State state = new State();
    private final ModuleManager modules;

    public ClutchModule(ModuleManager modules) {
        super("clutch", "Clutch", ModuleCategory.UTILITY);
        this.modules = modules;
    }

    private Settings settings() {
        Settings s = new Settings();
        s.range = this.number("range");
        s.fov = this.number("max_aim_dist");
        s.height = this.number("min_height");
        s.clickSpeed = this.number("click_speed");
        s.randomization = this.number("randomization");
        s.aimSpeed = this.number("aim_speed");
        s.aimMult = this.number("aim_mult");
        s.aimStrength = this.number("aim_mult_strength");
        s.snapDelay = this.number("snapback_delay");
        s.snapDuration = this.number("snapback_duration");
        s.select = this.choice("select_blocks");
        s.sideways = this.flag("sideways_only");
        s.multipoint = this.flag("aim_multipoint");
        s.instantJump = this.flag("snapback_instant_on_jump");
        s.disableAfter = this.flag("snapback_disable_after");
        s.air = this.flag("require_air");
        s.damage = this.flag("require_damage");
        s.backwards = this.flag("require_backwards");
        return s;
    }

    @Override
    public boolean listens(int type) {
        return type == 0 || type == 1 || type == 13 || type == 18 || type == 26;
    }

    @Override
    public void onEvent(ClientContext c, SemanticEvent e) {
        PlacementFrame.Game i = new PlacementFrame.Game(c, this.modules, this);
        if (e.type == 26) {
            this.cleanup();
        } else if (e.type == 0) {
            this.state.placementTick(i, this.number("click_speed"));
        } else if (e.type == 1) {
            this.state.release(i, (float)e.elapsedSeconds);
        } else if (e.type == 18) {
            this.state.update(i, this.settings(), RecoveredRandom.SHARED, RecoveredRandom.now());
        }
        // Event 13 (rotation request) is deliberately not answered: the camera itself turns, nothing is silent.
    }

    private void cleanup() {
        this.state.clear();
        PlacementSelection.release(this);
    }

    @Override
    protected void onDisable(ClientContext c) {
        this.cleanup();
    }

    @Override
    public void onWorldUnload(ClientContext c) {
        this.cleanup();
    }

    public strictfp static final class State {
        public float clickTimer;
        public int x;
        public int y;
        public int z;
        public int unhurt;
        public int phase;
        public int snapDelay;
        public int snapRemaining;
        public boolean placement;
        public boolean centered;
        public boolean correctMovement;
        public boolean disableLatched;
        public Vec3 selected = new Vec3(0.0, 0.0, 0.0);
        public double jumpAccumulator;
        private boolean hasOrigin;
        private float originYaw;
        private float originPitch;
        /** Rotation step computed on the last client tick that has not been handed to the camera yet. */
        private float spreadYaw;
        private float spreadPitch;
        private float spreadLeft;
        private final RecoveredRandom.Smooth inward = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth jitterX = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth jitterZ = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth holeX = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth holeZ = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Smooth pitchNoise = new RecoveredRandom.Smooth();
        private final RecoveredRandom.Segment speedX = new RecoveredRandom.Segment();
        private final RecoveredRandom.Segment speedZ = new RecoveredRandom.Segment();

        private static float f(int a) {
            return ActionConstants.f(a);
        }

        private static double d(int a) {
            return ActionConstants.d(a);
        }

        private static float smooth(RecoveredRandom.Smooth s, float low, float high, double period, RecoveredRandom r, double now) {
            return s.sample(low, high, period, now, r);
        }

        public static boolean scoreRejected(float score, float best, long maximum, long distance) {
            return score > best && maximum <= distance;
        }

        public Face face(Vec3 eye, float yaw, float pitch, Vec3 position, int bx, int by, int bz, int dx, int dy, int dz, Settings s, RecoveredRandom r, double now) {
            double zLow;
            float inner = State.smooth(this.inward, 0.0f, State.f(1401200), State.d(1401208), r, now);
            float jx = State.smooth(this.jitterX, State.f(1401216), State.f(1401220), State.d(1401224), r, now);
            float jz = State.smooth(this.jitterZ, State.f(1401216), State.f(1401220), State.d(1401224), r, now);
            double[] jitter = new double[]{jz * s.randomization, jx * s.randomization};
            if (!s.multipoint) {
                double[] remainder = new double[]{DoubleNumeric.remainder(position.field_72450_a, State.d(1401208)), DoubleNumeric.remainder(position.field_72449_c, State.d(1401208))};
                double[] observed = new double[]{position.field_72449_c, position.field_72450_a};
                double[] previous = new double[]{this.selected.field_72449_c, this.selected.field_72450_a};
                int lane = 0;
                while (lane < 2) {
                    long mask = ActionConstants.longAt(1401232 + lane * 8);
                    double value = Double.longBitsToDouble(Double.doubleToRawLongBits(remainder[lane]) & mask);
                    boolean beyond = State.d(1401248 + lane * 8) < value;
                    double adjustment = State.d(1401264 + lane * 8);
                    double changed = value + adjustment;
                    double folded = beyond ? Double.longBitsToDouble(Double.doubleToRawLongBits(changed) & mask) : value;
                    double weight = previous[lane] < observed[lane] ? adjustment : State.d(1401280 + lane * 8);
                    int n = lane++;
                    jitter[n] = jitter[n] + folded * weight;
                }
            }
            int ax = PlacementGeometry.magnitude(dx);
            int az = PlacementGeometry.magnitude(dz);
            double offset = (double)(s.randomization * inner) + State.d(1401296);
            double inverse = State.d(1401208) - offset;
            double xLow = offset;
            double xHigh = inverse;
            double zHigh = zLow = (double)(dz >>> 31);
            if (Integer.compareUnsigned(az, ax) < 0) {
                xHigh = xLow = (double)(dx >>> 31);
                zLow = offset;
                zHigh = inverse;
            }
            int blockX = dx + bx;
            int blockY = dy + by;
            int blockZ = dz + bz;
            float pointX = RotationMath.clamp((float)(xLow + (double)blockX), (float)(xHigh + (double)blockX), (float)(jitter[1] + position.field_72450_a));
            double half = State.d(1401304);
            double baseY = (double)blockY + half;
            int magnitude = PlacementGeometry.magnitude(dx) + PlacementGeometry.magnitude(dz);
            float pointY = RotationMath.clamp(0.0f, State.f(1401312), (float)((double)magnitude * half));
            float pointZ = RotationMath.clamp((float)(zLow + (double)blockZ), (float)(zHigh + (double)blockZ), (float)(jitter[0] + position.field_72449_c));
            Vec3 point = new Vec3((double)pointX, (double)pointY + baseY, (double)pointZ);
            float[] desired = RotationMath.angles(eye, point);
            float yawValue = Float.intBitsToFloat(Float.floatToRawIntBits(RotationMath.wrap(desired[0] - yaw)) & ActionConstants.intAt(1401328));
            float pitchValue = Float.intBitsToFloat(Float.floatToRawIntBits(desired[1] - pitch) & Integer.MAX_VALUE);
            return new Face(point, yawValue + pitchValue);
        }

        public void placementTick(PlacementFrame i, float cps) {
            BlockPos block;
            MovingObjectPosition hit;
            if (this.clickTimer > 0.0f) {
                this.clickTimer += State.f(1400944);
                if (this.clickTimer > 0.0f) {
                    return;
                }
            }
            this.clickTimer = State.f(1400948) / cps + this.clickTimer;
            if (i.ready() && this.placement && (hit = i.hit()) != null && hit.field_72313_a == MovingObjectPosition.MovingObjectType.BLOCK && (block = hit.func_178782_a()).func_177958_n() == this.x && block.func_177956_o() == this.y && block.func_177952_p() == this.z && this.centered != (hit.field_178784_b.ordinal() != 1)) {
                i.press();
                Vec3 adjacent = ActionAccess.adjacentPosition(hit);
                this.x = RecoveredMath.truncateInt(adjacent.field_72450_a);
                this.y = RecoveredMath.truncateInt(adjacent.field_72448_b);
                this.z = RecoveredMath.truncateInt(adjacent.field_72449_c);
            }
        }

        private boolean search(PlacementFrame i, Settings s, Vec3 eye, AxisAlignedBB b, float yaw, float pitch, RecoveredRandom r, double now) {
            this.centered = false;
            double gx = (b.field_72340_a + b.field_72336_d) * State.d(1400984);
            double gy = b.field_72338_b + State.d(1400992);
            double gz = (b.field_72339_c + b.field_72334_f) * State.d(1400984);
            int ix = RecoveredMath.truncateInt(DoubleNumeric.floor(gx));
            int iy = RecoveredMath.truncateInt(DoubleNumeric.floor(gy));
            int iz = RecoveredMath.truncateInt(DoubleNumeric.floor(gz));
            if (s.height > 0.0f) {
                int compared;
                int step = 1;
                int queryY = iy;
                do {
                    if (i.block(ix, queryY, iz) != 0) {
                        return false;
                    }
                    compared = step++;
                    --queryY;
                } while (s.height > (float)compared);
            }
            Vec3 position = new Vec3(gx, gy, gz);
            Vec3 bestTarget = eye;
            int bestX = ix;
            int bestY = iy;
            int bestZ = iz;
            float bestScore = State.f(1401000);
            long maxDistance = -3L;
            int count = ActionConstants.shortAt(1401472 + 2 * RecoveredMath.truncateInt(s.range));
            if ((double)this.y <= gy && i.block(this.x, this.y, this.z) != 0) {
                MovingObjectPosition hit;
                Face retained = this.face(eye, yaw, pitch, position, ix, iy, iz, this.x - ix, this.y - iy, this.z - iz, s, r, now);
                if (!(retained.score > s.fov) && PlacementGeometry.squared(eye, retained.point) < State.d(1401008) && (hit = i.ray(eye, retained.point)) != null && hit.func_178782_a() != null && hit.func_178782_a().func_177958_n() == this.x && hit.func_178782_a().func_177956_o() == this.y && hit.func_178782_a().func_177952_p() == this.z) {
                    bestTarget = retained.point;
                    bestX = this.x;
                    bestY = this.y;
                    bestZ = this.z;
                    bestScore = retained.score;
                }
            }
            if (bestScore != State.f(1401000) || Float.isNaN(bestScore)) {
                int sum = (int)PlacementGeometry.absdiff(bestX, ix) + (int)PlacementGeometry.absdiff(bestY, iy) + (int)PlacementGeometry.absdiff(bestZ, iz);
                maxDistance = Integer.toUnsignedLong(sum) - 2L;
            }
            for (int k = 0; k < count; ++k) {
                int dz;
                int cz;
                int dy;
                int cy;
                int code = ActionConstants.shortAt(1401488 + 2 * k);
                int dx = (code & 0xF) - 8;
                int cx = ix + dx;
                if (i.block(cx, cy = iy + (dy = (code >>> 4 & 0xF) - 8), cz = iz + (dz = (code >>> 8 & 0xF) - 8)) == 0) continue;
                if (dx == 0 && dz == 0) {
                    if (s.sideways) {
                        return false;
                    }
                    float j = State.smooth(this.inward, 0.0f, State.f(1401016), State.d(1401024), r, now);
                    double inset = State.d(1401032) + (double)(j * s.randomization);
                    float sy = State.smooth(this.holeX, State.f(1401040), State.f(1401044), State.d(1401024), r, now);
                    float sz = State.smooth(this.holeZ, State.f(1401040), State.f(1401044), State.d(1401024), r, now);
                    float px = RotationMath.clamp((float)((double)cx + inset), (float)((double)(cx + 1) - inset), (float)(gx + (double)(sy * s.randomization)));
                    float pz = RotationMath.clamp((float)((double)cz + inset), (float)((double)(cz + 1) - inset), (float)(gz + (double)(sz * s.randomization)));
                    this.selected = new Vec3((double)px, State.d(1401024), (double)pz);
                    this.x = cx;
                    this.y = cy;
                    this.z = cz;
                    this.centered = true;
                    return true;
                }
                long distance = (long)Math.abs(dx) + (long)Math.abs(dy) + (long)Math.abs(dz);
                count = ActionConstants.shortAt(1401472 + 2 * (int)distance);
                Face candidate = this.face(eye, yaw, pitch, position, ix, iy, iz, dx, dy, dz, s, r, now);
                if (State.scoreRejected(candidate.score, bestScore, maxDistance, distance) || !(PlacementGeometry.squared(eye, candidate.point) < State.d(1401008))) continue;
                bestTarget = candidate.point;
                bestX = cx;
                bestY = cy;
                bestZ = cz;
                bestScore = candidate.score;
            }
            if (bestScore > s.fov) {
                return false;
            }
            this.selected = bestTarget;
            this.x = bestX;
            this.y = bestY;
            this.z = bestZ;
            return true;
        }

        /**
         * Aim is decided once per tick, but a whole tick's step used to land in a single frame (a 20 Hz stair step).
         * The step is queued here and handed to the camera evenly over the tick's duration instead.
         */
        private void queue(float yaw, float pitch) {
            this.spreadYaw = yaw;
            this.spreadPitch = pitch;
            this.spreadLeft = 0.05f;
        }

        /** Hands the unreleased part of the queued step to the camera right away. */
        private void flush(PlacementFrame i) {
            if (this.spreadLeft > 0.0f) {
                i.publish(this.spreadYaw, this.spreadPitch);
            }
            this.spreadYaw = 0.0f;
            this.spreadPitch = 0.0f;
            this.spreadLeft = 0.0f;
        }

        /** Once per rendered frame: releases this frame's share of the queued step. */
        public void release(PlacementFrame i, float elapsed) {
            if (this.spreadLeft <= 0.0f || !i.ready()) {
                return;
            }
            float share = elapsed >= this.spreadLeft ? 1.0f : Math.max(elapsed, 0.0f) / this.spreadLeft;
            i.publish(this.spreadYaw * share, this.spreadPitch * share);
            this.spreadYaw -= this.spreadYaw * share;
            this.spreadPitch -= this.spreadPitch * share;
            this.spreadLeft = share >= 1.0f ? 0.0f : this.spreadLeft - elapsed;
        }

        public void update(PlacementFrame i, Settings s, RecoveredRandom r, double now) {
            this.correctMovement = false;
            this.placement = false;
            this.flush(i);
            if (i.ready()) {
                boolean phaseActive;
                boolean ground = i.ground();
                this.unhurt = i.hurt() == 0 ? this.unhurt + 1 : 0;
                boolean bl = phaseActive = this.phase > 0;
                if (phaseActive) {
                    --this.phase;
                }
                if (phaseActive && ground && i.rotationAvailable() && s.instantJump && i.jump()) {
                    float yaw = i.yaw() + i.offsetYaw();
                    float pitch = i.pitch() + i.offsetPitch();
                    double multiplier = this.jumpAccumulator < 0.0 ? State.d(1401184) : State.d(1401176);
                    float a = (float)((double)r.interval(State.f(1401192), State.f(1401196)) * multiplier);
                    float b = (float)((double)r.interval(State.f(1401192), State.f(1401196)) * multiplier);
                    this.jumpAccumulator += (double)a;
                    float outYaw = a * s.randomization + i.storedYaw() - yaw;
                    float outPitch = b * s.randomization + i.storedPitch() - pitch;
                    i.publish(RotationMath.wrap(outYaw), outPitch);
                    this.correctMovement = true;
                    this.snapDelay = RecoveredMath.truncateInt(s.snapDuration);
                } else {
                    boolean found;
                    boolean doSearch;
                    AxisAlignedBB box = i.box();
                    Vec3 eye = i.eye();
                    float yaw = i.yaw() + i.offsetYaw();
                    float pitch = i.pitch() + i.offsetPitch();
                    boolean bl2 = doSearch = !(s.air && ground || this.unhurt >= 11 && s.damage || i.mounted());
                    if (doSearch && s.backwards) {
                        double[] velocity = i.velocity();
                        double length = NumericServices.hypot(velocity[0], velocity[2]);
                        if (length == 0.0) {
                            doSearch = false;
                        } else {
                            float normalized = (float)((double)i.yaw() * State.d(1400960) / State.d(1400968) + State.d(1400960));
                            float fx = RotationMath.sine(normalized);
                            float fy = RotationMath.cosine(normalized);
                            double ratio = NumericServices.acos(((double)fy * velocity[2] + (double)fx * velocity[0]) / length);
                            if (!(State.d(1400976) > ratio)) {
                                doSearch = false;
                            }
                        }
                    }
                    boolean bl3 = found = doSearch && this.search(i, s, eye, box, yaw, pitch, r, now);
                    if (found) {
                        if (s.select == 1 || s.select == 2) {
                            i.select(s.select == 2, false);
                        }
                        this.placement = i.heldBlock();
                        if (this.placement) {
                            if (!this.hasOrigin && !i.rotationAvailable()) {
                                this.hasOrigin = true;
                                this.originYaw = yaw;
                                this.originPitch = pitch;
                            }
                            float high = (float)((double)s.randomization * State.d(1400984) + State.d(1401024));
                            this.snapDelay = RecoveredMath.truncateInt(r.interval(State.f(1401048), high) * s.snapDelay);
                            this.phase = 10;
                            this.disableLatched = s.disableAfter;
                        }
                    }
                    if (!this.placement) {
                        if (this.snapDelay > 0) {
                            --this.snapDelay;
                            this.snapRemaining = RecoveredMath.truncateInt(s.snapDuration);
                        } else {
                            if (this.snapRemaining <= 0) {
                                this.hasOrigin = false;
                                if (this.disableLatched) {
                                    i.disable();
                                    this.disableLatched = false;
                                }
                                return;
                            }
                            --this.snapRemaining;
                        }
                    }
                    if (i.claim(1000)) {
                        this.correctMovement = true;
                        if (!this.placement) {
                            if (this.snapDelay <= 0) {
                                if (this.snapRemaining < 1) {
                                    this.hasOrigin = false;
                                    if (this.disableLatched) {
                                        i.disable();
                                        this.disableLatched = false;
                                    }
                                } else if (this.hasOrigin || i.rotationAvailable()) {
                                    float homeYaw = this.hasOrigin ? this.originYaw : i.storedYaw();
                                    float homePitch = this.hasOrigin ? this.originPitch : i.storedPitch();
                                    float deltaYaw = RotationMath.wrap(homeYaw - (i.yaw() + i.offsetYaw()));
                                    float deltaPitch = homePitch - (i.pitch() + i.offsetPitch());
                                    float rate = (float)((double)State.f(1401048) / (double)this.snapRemaining);
                                    this.queue(deltaYaw * rate, deltaPitch * rate);
                                }
                            }
                        } else {
                            Vec3 direction = PlacementGeometry.direction(i.yaw(), i.pitch());
                            double extent = State.d(1401064);
                            Vec3 collision = new Vec3(extent * direction.field_72450_a, extent * direction.field_72448_b, extent * direction.field_72449_c);
                            double[] query = new double[]{(double)this.x + State.d(1401072), (double)this.y + State.d(1401080), (double)this.z + State.d(1401088), (double)this.x + State.d(1401096), (double)this.y + 1.0, (double)this.z + State.d(1401056)};
                            Vec3 hit = PlacementGeometry.rayPoint(query, eye, collision);
                            if (hit == null || !(hit.field_72448_b < (double)this.y + State.d(1401104))) {
                                float[] desired = RotationMath.angles(eye, this.selected);
                                float deltaYaw = desired[0] - yaw;
                                float deltaPitch = desired[1] - pitch;
                                float gate = !((double)desired[1] > State.d(1401112)) ? RotationMath.wrap(deltaYaw) : State.smooth(this.pitchNoise, State.f(1401120), State.f(1401124), State.d(1400984), r, now) * s.randomization;
                                float low = (float)((double)s.randomization * State.d(1401128) + State.d(1401024));
                                float high = State.f(1401048);
                                float a = this.speedX.sample(low, high, State.d(1401136), State.d(1401024), r) * s.aimSpeed;
                                float b = this.speedZ.sample(low, high, State.d(1401136), State.d(1401024), r) * s.aimSpeed;
                                float negativeA = Float.intBitsToFloat(Float.floatToRawIntBits(a) ^ ActionConstants.intAt(1401152));
                                float negativeB = Float.intBitsToFloat(Float.floatToRawIntBits(b) ^ ActionConstants.intAt(1401152));
                                float first = RotationMath.clamp(negativeA, a, gate);
                                float second = RotationMath.clamp(negativeB, b, deltaPitch);
                                float accumA = s.aimMult;
                                float accumB = s.aimMult;
                                accumA += this.speedX.sample(State.f(1401168), State.f(1401016), State.d(1401136), State.d(1401024), r);
                                accumB += this.speedZ.sample(State.f(1401168), State.f(1401016), State.d(1401136), State.d(1401024), r);
                                this.queue(((accumA *= gate) - first) * s.aimStrength + first, ((accumB *= deltaPitch) - second) * s.aimStrength + second);
                            }
                        }
                    }
                }
            }
        }

        public void clear() {
            this.disableLatched = false;
            this.correctMovement = false;
            this.centered = false;
            this.placement = false;
            this.clickTimer = 0.0f;
            this.snapRemaining = 0;
            this.snapDelay = 0;
            this.phase = 0;
            this.unhurt = 0;
            this.z = 0;
            this.y = 0;
            this.x = 0;
            this.selected = new Vec3(0.0, 0.0, 0.0);
            this.jumpAccumulator = 0.0;
            this.spreadYaw = 0.0f;
            this.spreadPitch = 0.0f;
            this.spreadLeft = 0.0f;
            this.hasOrigin = false;
        }
    }

    public strictfp static final class Settings {
        public float range;
        public float fov;
        public float height;
        public float clickSpeed;
        public float randomization;
        public float aimSpeed;
        public float aimMult;
        public float aimStrength;
        public float snapDelay;
        public float snapDuration;
        public int select;
        public boolean sideways;
        public boolean multipoint;
        public boolean instantJump;
        public boolean disableAfter;
        public boolean air;
        public boolean damage;
        public boolean backwards;
    }

    public strictfp static final class Face {
        public final Vec3 point;
        public final float score;

        Face(Vec3 point, float score) {
            this.point = point;
            this.score = score;
        }
    }
}


package dev.slinky.client.render;

import dev.slinky.client.RecoveredMath;
import dev.slinky.client.numeric.FloatTrigonometry;
import dev.slinky.client.numeric.NumericServices;
import dev.slinky.client.render.RenderConstants;
import dev.slinky.client.render.RenderMath;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public strictfp final class CanvasPath {
    private final List<Float> commands = new ArrayList<Float>();
    private final List<Path> paths = new ArrayList<Path>();
    public final float[] bounds = new float[4];
    public final float tolerance;
    public final float distanceTolerance;
    public final float fringe;

    public CanvasPath(float tolerance, float distanceTolerance, float fringe) {
        this.tolerance = tolerance;
        this.distanceTolerance = distanceTolerance;
        this.fringe = fringe;
    }

    private static float c(int r) {
        return RenderConstants.f(r);
    }

    private static float neg(float x) {
        return Float.intBitsToFloat(Float.floatToRawIntBits(x) ^ Integer.MIN_VALUE);
    }

    private static float abs(float x) {
        float n = CanvasPath.neg(x);
        return n <= x ? x : n;
    }

    public CanvasPath command(float ... values) {
        for (float f : values) {
            this.commands.add(Float.valueOf(f));
        }
        this.paths.clear();
        return this;
    }

    public CanvasPath transform(float[] matrix) {
        int n;
        for (int i = 0; i < this.commands.size(); i += n) {
            int kind = (int)this.commands.get(i).floatValue();
            int pairs = kind != 0 && kind != 1 ? (kind == 2 ? 3 : 0) : 1;
            for (int j = 0; j < pairs; ++j) {
                int at = i + 1 + j * 2;
                float x = this.commands.get(at).floatValue();
                float y = this.commands.get(at + 1).floatValue();
                this.commands.set(at, Float.valueOf(x * matrix[0] + y * matrix[2] + matrix[4]));
                this.commands.set(at + 1, Float.valueOf(x * matrix[1] + y * matrix[3] + matrix[5]));
            }
            if (kind != 0 && kind != 1) {
                if (kind == 2) {
                    n = 7;
                    continue;
                }
                if (kind == 4) {
                    n = 2;
                    continue;
                }
                n = 1;
                continue;
            }
            n = 3;
        }
        this.paths.clear();
        return this;
    }

    public CanvasPath rectangle(float x, float y, float w, float h) {
        return this.command(0.0f, x, y, 1.0f, x, h + y, 1.0f, w + x, h + y, 1.0f, w + x, y, 3.0f);
    }

    public CanvasPath rounded(float x, float y, float w, float h, float tl, float tr, float br, float bl) {
        float threshold = CanvasPath.c(2839776);
        if (threshold > tl && threshold > tr && threshold > br && threshold > bl) {
            return this.rectangle(x, y, w, h);
        }
        float nw = CanvasPath.neg(w);
        float nh = CanvasPath.neg(h);
        float hw = (w >= nw ? w : nw) * CanvasPath.c(2839808);
        float hh = (h >= nh ? h : nh) * CanvasPath.c(2839808);
        float sx = CanvasPath.c(nw <= w ? 2839812 : 2839816);
        float sy = CanvasPath.c(nh <= h ? 2839812 : 2839816);
        float xb = RenderMath.min(bl, hw) * sx;
        float yb = RenderMath.min(bl, hh) * sy;
        float xr = RenderMath.min(br, hw) * sx;
        float yr = RenderMath.min(br, hh) * sy;
        float xt = RenderMath.min(tr, hw) * sx;
        float yt = RenderMath.min(tr, hh) * sy;
        float xl = RenderMath.min(tl, hw) * sx;
        float yl = RenderMath.min(tl, hh) * sy;
        float bottom = h + y;
        float right = w + x;
        float k = CanvasPath.c(2839840);
        float k0 = CanvasPath.c(2839824);
        float k1 = CanvasPath.c(2839828);
        return this.command(0.0f, x, y + yl, 1.0f, x, bottom - yb, 2.0f, x, CanvasPath.neg(yb) * k0 + bottom, xb * k1 + x, bottom, xb + x, bottom, 1.0f, right - xr, bottom, 2.0f, right - xr * k, bottom, right, bottom - yr * k, right, bottom - yr, 1.0f, right, yt + y, 2.0f, right, yt * k0 + y, CanvasPath.neg(xt) * k1 + right, y, right - xt, y, 1.0f, x + xl, y, 2.0f, xl * k + x, y, x, yl * k + y, x, y + yl, 3.0f);
    }

    public CanvasPath ellipse(float x, float y, float rx, float ry) {
        float a = CanvasPath.c(2839872);
        float b = CanvasPath.c(2839876);
        float left = x - rx;
        float right = x + rx;
        float bottom = y + ry;
        float top = y - ry;
        float bc = ry * a + y;
        float lc = CanvasPath.neg(rx) * b + x;
        float tc = CanvasPath.neg(ry) * a + y;
        float rc = rx * b + x;
        return this.command(0.0f, left, y, 2.0f, left, bc, lc, bottom, x, bottom, 2.0f, rc, bottom, right, bc, right, y, 2.0f, right, tc, rc, top, x, top, 2.0f, lc, top, left, tc, left, y, 3.0f);
    }

    public List<Float> commands() {
        return Collections.unmodifiableList(this.commands);
    }

    public List<Path> paths() {
        this.flatten();
        return Collections.unmodifiableList(this.paths);
    }

    private void point(Path path, float x, float y, int flags) {
        if (!path.points.isEmpty()) {
            Point p = path.points.get(path.points.size() - 1);
            float dx = x - p.x;
            float dy = y - p.y;
            if (this.distanceTolerance * this.distanceTolerance > dx * dx + dy * dy) {
                p.flags |= flags;
                return;
            }
        }
        path.points.add(new Point(x, y, flags));
    }

    private void bezier(Path p, float x1, float y1, float x2, float y2, float x3, float y3, float x4, float y4, int level, int flags) {
        if (level <= 10) {
            float dx = x4 - x1;
            float dy = y4 - y1;
            float d2 = CanvasPath.abs((x2 - x4) * dy - (y2 - y4) * dx);
            float d3 = CanvasPath.abs((x3 - x4) * dy - (y3 - y4) * dx);
            float distance = d3 + d2;
            if ((dx * dx + dy * dy) * this.tolerance > distance * distance) {
                this.point(p, x4, y4, flags);
            } else {
                float half = CanvasPath.c(2842720);
                float x12 = (x1 + x2) * half;
                float y12 = (y1 + y2) * half;
                float x23 = (x2 + x3) * half;
                float y23 = (y2 + y3) * half;
                float x34 = (x4 + x3) * half;
                float y34 = (y4 + y3) * half;
                float x123 = (x23 + x12) * half;
                float y123 = (y23 + y12) * half;
                float x234 = (x23 + x34) * half;
                float y234 = (y23 + y34) * half;
                float x = (x234 + x123) * half;
                float y = (y234 + y123) * half;
                this.bezier(p, x1, y1, x12, y12, x123, y123, x, y, level + 1, 0);
                this.bezier(p, x, y, x234, y234, x34, y34, x4, y4, level + 1, flags);
            }
        }
    }

    public void flatten() {
        if (this.paths.isEmpty()) {
            Path p = null;
            int i = 0;
            while (i < this.commands.size()) {
                int kind = RecoveredMath.truncateInt(this.commands.get(i).floatValue());
                if (kind == 0) {
                    p = new Path();
                    this.paths.add(p);
                }
                if (kind != 0 && kind != 1) {
                    if (kind == 2) {
                        if (p != null && !p.points.isEmpty()) {
                            Point previous = p.points.get(p.points.size() - 1);
                            this.bezier(p, previous.x, previous.y, this.commands.get(i + 1).floatValue(), this.commands.get(i + 2).floatValue(), this.commands.get(i + 3).floatValue(), this.commands.get(i + 4).floatValue(), this.commands.get(i + 5).floatValue(), this.commands.get(i + 6).floatValue(), 0, 1);
                        }
                        i += 7;
                        continue;
                    }
                    if (kind == 3) {
                        if (p != null) {
                            p.closed = true;
                        }
                        ++i;
                        continue;
                    }
                    if (kind == 4) {
                        if (p != null) {
                            p.winding = RecoveredMath.truncateInt(this.commands.get(i + 1).floatValue());
                        }
                        i += 2;
                        continue;
                    }
                    ++i;
                    continue;
                }
                if (p != null) {
                    this.point(p, this.commands.get(i + 1).floatValue(), this.commands.get(i + 2).floatValue(), 1);
                }
                i += 3;
            }
            for (int j = 0; j < 4; ++j) {
                this.bounds[j] = CanvasPath.c(2839936 + 4 * j);
            }
            float half = CanvasPath.c(2839952);
            float threshold = CanvasPath.c(2839956);
            float one = CanvasPath.c(2839960);
            for (Path path : this.paths) {
                List<Point> ps = path.points;
                if (ps.isEmpty()) continue;
                Point first = ps.get(0);
                Point last = ps.get(ps.size() - 1);
                float dx = first.x - last.x;
                float dy = first.y - last.y;
                if (this.distanceTolerance * this.distanceTolerance > dx * dx + dy * dy) {
                    ps.remove(ps.size() - 1);
                    path.closed = true;
                }
                if (ps.size() > 2) {
                    float area = 0.0f;
                    for (int ix = 2; ix < ps.size(); ++ix) {
                        Point a = ps.get(ix - 1);
                        Point b = ps.get(ix);
                        area += (b.x - first.x) * (a.y - first.y) - (b.y - first.y) * (a.x - first.x);
                    }
                    area *= half;
                    if (path.winding == 1 && 0.0f > area || path.winding == 2 && area > 0.0f) {
                        Collections.reverse(ps);
                    }
                }
                if (ps.isEmpty()) continue;
                Point previous = ps.get(ps.size() - 1);
                for (Point next : ps) {
                    dx = next.x - previous.x;
                    dy = next.y - previous.y;
                    float length = (float)StrictMath.sqrt(dx * dx + dy * dy);
                    if (length > threshold) {
                        float inverse = one / length;
                        dx *= inverse;
                        dy *= inverse;
                    }
                    previous.dx = dx;
                    previous.dy = dy;
                    previous.length = length;
                    this.bounds[0] = RenderMath.min(this.bounds[0], previous.x);
                    this.bounds[1] = RenderMath.min(this.bounds[1], previous.y);
                    this.bounds[2] = RenderMath.max(this.bounds[2], previous.x);
                    this.bounds[3] = RenderMath.max(this.bounds[3], previous.y);
                    previous = next;
                }
            }
        }
    }

    public void joins(float width, int join, float miter) {
        this.flatten();
        float one = CanvasPath.c(2842752);
        float half = CanvasPath.c(2842784);
        float threshold = CanvasPath.c(2842788);
        float maximum = CanvasPath.c(2842792);
        float minimum = CanvasPath.c(2842796);
        float inverse = width > 0.0f ? one / width : 0.0f;
        for (Path path : this.paths) {
            path.bevels = 0;
            int left = 0;
            if (path.points.isEmpty()) continue;
            Point previous = path.points.get(path.points.size() - 1);
            for (Point p : path.points) {
                float limit;
                p.mx = (previous.dy + p.dy) * half;
                p.my = (CanvasPath.neg(p.dx) - previous.dx) * half;
                float square = p.mx * p.mx + p.my * p.my;
                if (square > threshold) {
                    float scale = RenderMath.min(maximum, one / square);
                    p.mx *= scale;
                    p.my *= scale;
                }
                p.flags &= 1;
                float cross = previous.dy * p.dx - previous.dx * p.dy;
                if (cross > 0.0f) {
                    ++left;
                    p.flags |= 2;
                }
                if (one > square * (limit = RenderMath.max(minimum, RenderMath.min(previous.length, p.length) * inverse)) * limit) {
                    p.flags |= 8;
                }
                if ((p.flags & 1) != 0 && ((join & 0xFFFFFFFD) == 1 || one > square * miter * miter)) {
                    p.flags |= 4;
                }
                if ((p.flags & 0xC) != 0) {
                    ++path.bevels;
                }
                previous = p;
            }
            path.convex = left == path.points.size();
        }
    }

    private static void vertex(List<float[]> out, float x, float y, float u) {
        CanvasPath.vertex(out, x, y, u, 1.0f);
    }

    private static void vertex(List<float[]> out, float x, float y, float u, float v) {
        out.add(new float[]{x, y, u, v});
    }

    private static float[][] bevel(boolean bevel, Point p0, Point p, float width) {
        float[] fArray;
        float[] fArray2;
        if (bevel) {
            float[] fArray3 = new float[2];
            fArray3[0] = p0.dy * width + p.x;
            fArray2 = fArray3;
            fArray3[1] = p.y - p0.dx * width;
        } else {
            float[] fArray4 = new float[2];
            fArray4[0] = p.mx * width + p.x;
            fArray2 = fArray4;
            fArray4[1] = p.my * width + p.y;
        }
        float[] a = fArray2;
        if (bevel) {
            float[] fArray5 = new float[2];
            fArray5[0] = p.dy * width + p.x;
            fArray = fArray5;
            fArray5[1] = p.y - p.dx * width;
        } else {
            fArray = (float[])a.clone();
        }
        float[] b = fArray;
        return new float[][]{a, b};
    }

    public static void bevelJoin(List<float[]> out, Point previous, Point p, float lw, float rw, float lu, float ru) {
        boolean left = (p.flags & 2) != 0;
        float[][] ab = CanvasPath.bevel((p.flags & 8) != 0, previous, p, left ? lw : CanvasPath.neg(rw));
        float sign = left ? CanvasPath.neg(rw) : lw;
        float ax = previous.dy * sign + p.x;
        float ay = CanvasPath.neg(previous.dx) * sign + p.y;
        float bx = p.dy * sign + p.x;
        float by = CanvasPath.neg(p.dx) * sign + p.y;
        float[] a = ab[0];
        float[] b = ab[1];
        if (left) {
            CanvasPath.vertex(out, a[0], a[1], lu);
            CanvasPath.vertex(out, ax, ay, ru);
        } else {
            CanvasPath.vertex(out, ax, ay, lu);
            CanvasPath.vertex(out, a[0], a[1], ru);
        }
        if ((p.flags & 4) != 0) {
            if (left) {
                CanvasPath.vertex(out, a[0], a[1], lu);
                CanvasPath.vertex(out, ax, ay, ru);
                CanvasPath.vertex(out, b[0], b[1], lu);
                CanvasPath.vertex(out, bx, by, ru);
            } else {
                CanvasPath.vertex(out, ax, ay, lu);
                CanvasPath.vertex(out, a[0], a[1], ru);
                CanvasPath.vertex(out, bx, by, lu);
                CanvasPath.vertex(out, b[0], b[1], ru);
            }
        } else {
            float cx = p.mx * sign + p.x;
            float cy = p.my * sign + p.y;
            if (left) {
                CanvasPath.vertex(out, p.x, p.y, 0.5f);
                CanvasPath.vertex(out, ax, ay, ru);
                CanvasPath.vertex(out, cx, cy, ru);
                CanvasPath.vertex(out, cx, cy, ru);
                CanvasPath.vertex(out, p.x, p.y, 0.5f);
                CanvasPath.vertex(out, bx, by, ru);
            } else {
                CanvasPath.vertex(out, ax, ay, lu);
                CanvasPath.vertex(out, p.x, p.y, 0.5f);
                CanvasPath.vertex(out, cx, cy, lu);
                CanvasPath.vertex(out, cx, cy, lu);
                CanvasPath.vertex(out, bx, by, lu);
                CanvasPath.vertex(out, p.x, p.y, 0.5f);
            }
        }
        if (left) {
            CanvasPath.vertex(out, b[0], b[1], lu);
            CanvasPath.vertex(out, bx, by, ru);
        } else {
            CanvasPath.vertex(out, bx, by, lu);
            CanvasPath.vertex(out, b[0], b[1], ru);
        }
    }

    public void expandFill(float width) {
        this.joins(width, 4, CanvasPath.c(2839984));
        boolean convex = this.paths.size() == 1 && this.paths.get((int)0).convex;
        float offset = this.fringe * CanvasPath.c(2839988);
        float left = convex ? offset : width + offset;
        float right = width - offset;
        float lu = convex ? CanvasPath.c(2839988) : 0.0f;
        for (Path path : this.paths) {
            path.fill.clear();
            path.stroke.clear();
            if (path.points.isEmpty()) continue;
            Point previous = path.points.get(path.points.size() - 1);
            for (Point p : path.points) {
                if (width > 0.0f) {
                    if ((p.flags & 4) != 0 && (p.flags & 2) == 0) {
                        CanvasPath.vertex(path.fill, previous.dy * offset + p.x, CanvasPath.neg(previous.dx) * offset + p.y, 0.5f);
                        CanvasPath.vertex(path.fill, p.dy * offset + p.x, p.y - p.dx * offset, 0.5f);
                    } else {
                        CanvasPath.vertex(path.fill, p.mx * offset + p.x, p.my * offset + p.y, 0.5f);
                    }
                } else {
                    CanvasPath.vertex(path.fill, p.x, p.y, 0.5f);
                }
                previous = p;
            }
            if (!(width > 0.0f)) continue;
            previous = path.points.get(path.points.size() - 1);
            for (Point p : path.points) {
                if ((p.flags & 0xC) != 0) {
                    CanvasPath.bevelJoin(path.stroke, previous, p, left, right, lu, 1.0f);
                } else {
                    CanvasPath.vertex(path.stroke, p.mx * left + p.x, p.my * left + p.y, lu);
                    CanvasPath.vertex(path.stroke, p.x - p.mx * right, p.y - p.my * right, 1.0f);
                }
                previous = p;
            }
            float[] a = path.stroke.get(0);
            float[] b = path.stroke.get(1);
            CanvasPath.vertex(path.stroke, a[0], a[1], lu);
            CanvasPath.vertex(path.stroke, b[0], b[1], 1.0f);
        }
    }

    private static float[] direction(Point a, Point b) {
        float[] fArray;
        float x = b.x - a.x;
        float y = b.y - a.y;
        float length = (float)StrictMath.sqrt(x * x + y * y);
        float inverse = CanvasPath.c(2840148) / length;
        float dx = inverse * x;
        float dy = inverse * y;
        if (length > CanvasPath.c(2840144)) {
            float[] fArray2 = new float[2];
            fArray2[0] = dx;
            fArray = fArray2;
            fArray2[1] = dy;
        } else {
            float[] fArray3 = new float[2];
            fArray3[0] = x;
            fArray = fArray3;
            fArray3[1] = y;
        }
        return fArray;
    }

    private static void flatCap(List<float[]> out, Point p, float dx, float dy, float width, float distance, float aa, float u0, float u1, boolean end) {
        float px = end ? dx * distance + p.x : p.x - dx * distance;
        float py = end ? dy * distance + p.y : p.y - dy * distance;
        float ax = dy * width + px;
        float ay = CanvasPath.neg(dx) * width + py;
        float bx = CanvasPath.neg(dy) * width + px;
        float by = dx * width + py;
        float ex = (end ? dx : CanvasPath.neg(dx)) * aa;
        float ey = (end ? dy : CanvasPath.neg(dy)) * aa;
        if (end) {
            CanvasPath.vertex(out, ax, ay, u0);
            CanvasPath.vertex(out, bx, by, u1);
        }
        CanvasPath.vertex(out, ex + ax, ey + ay, u0, 0.0f);
        CanvasPath.vertex(out, ex + bx, ey + by, u1, 0.0f);
        if (!end) {
            CanvasPath.vertex(out, ax, ay, u0);
            CanvasPath.vertex(out, bx, by, u1);
        }
    }

    private static void roundCap(List<float[]> out, Point p, float dx, float dy, float width, int divisions, float u0, float u1, boolean end) {
        if (end) {
            CanvasPath.vertex(out, dy * width + p.x, CanvasPath.neg(dx) * width + p.y, u0);
            CanvasPath.vertex(out, CanvasPath.neg(dy) * width + p.x, dx * width + p.y, u1);
        }
        float denominator = divisions - 1;
        for (int i = 0; i < divisions; ++i) {
            float angle = (float)i / denominator * CanvasPath.c(2840096);
            float ax = FloatTrigonometry.cosine(angle) * width;
            float ay = FloatTrigonometry.sine(angle) * width;
            float x = (end ? dx : CanvasPath.neg(dx)) * ay + (CanvasPath.neg(dy) * ax + p.x);
            float y = (end ? dy : CanvasPath.neg(dy)) * ay + (dx * ax + p.y);
            if (end) {
                CanvasPath.vertex(out, p.x, p.y, 0.5f);
            }
            CanvasPath.vertex(out, x, y, u0);
            if (end) continue;
            CanvasPath.vertex(out, p.x, p.y, 0.5f);
        }
        if (!end) {
            CanvasPath.vertex(out, dy * width + p.x, CanvasPath.neg(dx) * width + p.y, u0);
            CanvasPath.vertex(out, CanvasPath.neg(dy) * width + p.x, dx * width + p.y, u1);
        }
    }

    private static void roundJoin(List<float[]> out, Point previous, Point p, float width, float lu, float ru, int divisions) {
        boolean left = (p.flags & 2) != 0;
        float[][] ab = CanvasPath.bevel((p.flags & 8) != 0, previous, p, left ? width : CanvasPath.neg(width));
        float a0 = NumericServices.atan2f(left ? previous.dx : CanvasPath.neg(previous.dx), left ? CanvasPath.neg(previous.dy) : previous.dy);
        float a1 = NumericServices.atan2f(left ? p.dx : CanvasPath.neg(p.dx), left ? CanvasPath.neg(p.dy) : p.dy);
        if (left ? a0 < a1 : a1 < a0) {
            a1 += CanvasPath.c(left ? 2840176 : 2840180);
        }
        float signed = left ? CanvasPath.neg(width) : width;
        float px = previous.dy * signed + p.x;
        float py = CanvasPath.neg(previous.dx) * signed + p.y;
        float qx = p.dy * signed + p.x;
        float qy = CanvasPath.neg(p.dx) * signed + p.y;
        float[] a = ab[0];
        float[] b = ab[1];
        if (left) {
            CanvasPath.vertex(out, a[0], a[1], lu);
            CanvasPath.vertex(out, px, py, ru);
        } else {
            CanvasPath.vertex(out, px, py, lu);
            CanvasPath.vertex(out, a[0], a[1], ru);
        }
        float arc = left ? a0 - a1 : a1 - a0;
        int count = RecoveredMath.truncateInt(RecoveredMath.ceiling(arc / CanvasPath.c(2840096) * (float)divisions));
        int n = count < 2 ? 2 : (count < divisions ? count : divisions);
        for (int i = 0; i < n; ++i) {
            float angle = (float)i / (float)(n - 1) * (a1 - a0) + a0;
            float x = FloatTrigonometry.cosine(angle) * width + p.x;
            float y = FloatTrigonometry.sine(angle) * width + p.y;
            if (left) {
                CanvasPath.vertex(out, p.x, p.y, 0.5f);
            }
            CanvasPath.vertex(out, x, y, left ? ru : lu);
            if (left) continue;
            CanvasPath.vertex(out, p.x, p.y, 0.5f);
        }
        if (left) {
            CanvasPath.vertex(out, b[0], b[1], lu);
            CanvasPath.vertex(out, qx, qy, ru);
        } else {
            CanvasPath.vertex(out, qx, qy, lu);
            CanvasPath.vertex(out, b[0], b[1], ru);
        }
    }

    public void expandStroke(float width, float aa, int cap, int join, float miter) {
        this.flatten();
        float arc = NumericServices.acosf(width / (this.tolerance + width));
        arc += arc;
        int steps = RecoveredMath.truncateInt(RecoveredMath.ceiling(CanvasPath.c(2840096) / arc));
        int divisions = steps >= 3 ? steps : 2;
        width = aa * CanvasPath.c(2840100) + width;
        float u0 = aa == 0.0f ? CanvasPath.c(2840100) : 0.0f;
        float u1 = CanvasPath.c(aa == 0.0f ? 2840108 : 2840104);
        float butt = aa * CanvasPath.c(2840112);
        float square = width - aa;
        this.joins(width, join, miter);
        for (Path path : this.paths) {
            Point p;
            path.fill.clear();
            path.stroke.clear();
            int count = path.points.size();
            if (count < 2) continue;
            Point previous = path.closed ? path.points.get(count - 1) : path.points.get(0);
            Point point = p = path.closed ? path.points.get(0) : path.points.get(1);
            if (!path.closed) {
                float[] dir = CanvasPath.direction(previous, p);
                if (cap == 0 || cap == 2) {
                    CanvasPath.flatCap(path.stroke, previous, dir[0], dir[1], width, cap == 0 ? butt : square, aa, u0, u1, false);
                } else if (cap == 1) {
                    CanvasPath.roundCap(path.stroke, previous, dir[0], dir[1], width, divisions, u0, u1, false);
                }
            }
            int start = path.closed ? 0 : 1;
            int end = path.closed ? count : count - 1;
            for (int i = start; i < end; ++i) {
                p = path.points.get(i);
                if ((p.flags & 0xC) != 0) {
                    if (join == 1) {
                        CanvasPath.roundJoin(path.stroke, previous, p, width, u0, u1, divisions);
                    } else {
                        CanvasPath.bevelJoin(path.stroke, previous, p, width, width, u0, u1);
                    }
                } else {
                    CanvasPath.vertex(path.stroke, p.mx * width + p.x, p.my * width + p.y, u0);
                    CanvasPath.vertex(path.stroke, p.x - p.mx * width, p.y - p.my * width, u1);
                }
                previous = p;
            }
            if (path.closed) {
                float[] a = path.stroke.get(0);
                float[] b = path.stroke.get(1);
                CanvasPath.vertex(path.stroke, a[0], a[1], u0);
                CanvasPath.vertex(path.stroke, b[0], b[1], u1);
                continue;
            }
            p = path.points.get(count - 1);
            float[] dir = CanvasPath.direction(previous, p);
            if (cap == 0 || cap == 2) {
                CanvasPath.flatCap(path.stroke, p, dir[0], dir[1], width, cap == 0 ? butt : square, aa, u0, u1, true);
                continue;
            }
            if (cap != 1) continue;
            CanvasPath.roundCap(path.stroke, p, dir[0], dir[1], width, divisions, u0, u1, true);
        }
    }

    public strictfp static final class Point {
        public float x;
        public float y;
        public float dx;
        public float dy;
        public float length;
        public float mx;
        public float my;
        public int flags;

        Point(float x, float y, int f) {
            this.x = x;
            this.y = y;
            this.flags = f;
        }
    }

    public strictfp static final class Path {
        public final List<Point> points = new ArrayList<Point>();
        public boolean closed;
        public boolean convex;
        public int winding = 1;
        public int bevels;
        public final List<float[]> fill = new ArrayList<float[]>();
        public final List<float[]> stroke = new ArrayList<float[]>();
    }
}


package dev.slinky.client.render;

import dev.slinky.client.RecoveredMath;
import dev.slinky.client.render.FontGeometry;
import dev.slinky.client.render.RenderConstants;
import dev.slinky.client.render.RenderMath;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Iterator;
import java.util.List;
import java.util.Objects;

public strictfp final class FontRasterization {
    private static float c(int at) {
        return RenderConstants.f(at);
    }

    private static float neg(float value) {
        return Float.intBitsToFloat(Float.floatToRawIntBits(value) ^ RenderConstants.i(2837712));
    }

    private static List<List<float[]>> contours(List<Vertex> vertices, float flatness) {
        ArrayList<List<float[]>> result = new ArrayList<List<float[]>>();
        ArrayList<float[]> current = null;
        float x = 0.0f;
        float y = 0.0f;
        for (Vertex vertex : vertices) {
            if (vertex.type == 1) {
                current = new ArrayList<float[]>();
                result.add(current);
                x = vertex.x;
                y = vertex.y;
                current.add(new float[]{x, y});
                continue;
            }
            if (vertex.type == 2) {
                x = vertex.x;
                y = vertex.y;
                current.add(new float[]{x, y});
                continue;
            }
            if (vertex.type == 3) {
                FontGeometry.quadratic(current, x, y, vertex.cx, vertex.cy, vertex.x, vertex.y, flatness, 0);
                x = vertex.x;
                y = vertex.y;
                continue;
            }
            if (vertex.type != 4) continue;
            FontGeometry.cubic(current, x, y, vertex.cx, vertex.cy, vertex.cx1, vertex.cy1, vertex.x, vertex.y, flatness, 0);
            x = vertex.x;
            y = vertex.y;
        }
        return result;
    }

    private static void clipped(float[] scan, int x, Active edge, float x0, float y0, float x1, float y1) {
        if (y0 != y1 && !(y0 > edge.end) && !(y1 < edge.start)) {
            if (y0 < edge.start) {
                x0 += (x1 - x0) * (edge.start - y0) / (y1 - y0);
                y0 = edge.start;
            }
            if (y1 > edge.end) {
                x1 += (x1 - x0) * (edge.end - y1) / (y1 - y0);
                y1 = edge.end;
            }
            float left = x;
            float right = x + 1;
            float height = (y1 - y0) * edge.direction;
            if (x0 <= left && x1 <= left) {
                int n = x;
                scan[n] = scan[n] + height;
            } else if (!(x0 >= right) || !(x1 >= right)) {
                float fraction = (x1 - left + (x0 - left)) * FontRasterization.c(2837740) + FontRasterization.c(2837728);
                int n = x;
                scan[n] = scan[n] + fraction * height;
            }
        }
    }

    private static void clippedFill(float[] scan, float[] fill, int x, Active edge, float x0, float y0, float x1, float y1) {
        FontRasterization.clipped(fill, x, edge, x0, y0, x1, y1);
    }

    private static void fill(float[] scan, float[] values, List<Active> active, float top, float bottom) {
        int width = scan.length;
        float one = FontRasterization.c(2837728);
        float negativeHalf = FontRasterization.c(2837740);
        float half = FontRasterization.c(2837744);
        for (Active edge : active) {
            float x0 = edge.x;
            float dx = edge.dx;
            if (dx != 0.0f) {
                float xBottom;
                float unclip = dx + x0;
                float xTop = edge.start > top ? (edge.start - top) * dx + x0 : x0;
                float f = xBottom = edge.end < bottom ? (edge.end - top) * dx + x0 : unclip;
                if (xTop >= 0.0f && xBottom >= 0.0f && xTop < (float)width && xBottom < (float)width) {
                    int last;
                    float sy0 = RenderMath.max(edge.start, top);
                    float sy1 = RenderMath.min(edge.end, bottom);
                    int first = RecoveredMath.truncateInt(xTop);
                    if (first == (last = RecoveredMath.truncateInt(xBottom))) {
                        float fraction = ((xBottom - (float)first + (xTop - (float)first)) * negativeHalf + one) * edge.direction;
                        int n = first;
                        scan[n] = scan[n] + fraction * (sy1 - sy0);
                        values[first + 1] = (sy1 - sy0) * edge.direction + values[first + 1];
                        continue;
                    }
                    float left = xTop;
                    float right = xBottom;
                    float dy = edge.dy;
                    float origin = x0;
                    if (xTop > xBottom) {
                        float flipped0 = top - sy0 + bottom;
                        float flipped1 = top - sy1 + bottom;
                        sy1 = flipped0;
                        sy0 = flipped1;
                        dy = FontRasterization.neg(dy);
                        left = xBottom;
                        right = xTop;
                        origin = unclip;
                        first = RecoveredMath.truncateInt(xBottom);
                        last = RecoveredMath.truncateInt(xTop);
                    }
                    float cross = ((float)(first + 1) - origin) * dy + top;
                    float area = (cross - sy0) * edge.direction;
                    float fraction = (left - (float)first + one) * negativeHalf + one;
                    int n = first;
                    scan[n] = scan[n] + fraction * area;
                    int span = last - (first + 1);
                    if (span > 0) {
                        float step = dy * edge.direction;
                        float halfStep = step * half;
                        int x = first + 1;
                        while (x < last) {
                            int n2 = x++;
                            scan[n2] = scan[n2] + (halfStep + area);
                            area += step;
                        }
                    }
                    float finalY = dy * (float)span + cross;
                    float lastFraction = ((right - (float)last) * negativeHalf + one) * edge.direction;
                    int n3 = last;
                    scan[n3] = scan[n3] + ((sy1 - finalY) * lastFraction + area);
                    values[last + 1] = (sy1 - sy0) * edge.direction + values[last + 1];
                    continue;
                }
                for (int x = 0; x < width; ++x) {
                    float leftx = x;
                    float rightx = x + 1;
                    float yLeft = (leftx - x0) / dx + top;
                    float yRight = (rightx - x0) / dx + top;
                    if (x0 < leftx && unclip > rightx) {
                        FontRasterization.clipped(scan, x, edge, x0, top, leftx, yLeft);
                        FontRasterization.clipped(scan, x, edge, leftx, yLeft, rightx, yRight);
                        FontRasterization.clipped(scan, x, edge, rightx, yRight, unclip, bottom);
                        continue;
                    }
                    if (unclip < leftx && x0 > rightx) {
                        FontRasterization.clipped(scan, x, edge, x0, top, rightx, yRight);
                        FontRasterization.clipped(scan, x, edge, rightx, yRight, leftx, yLeft);
                        FontRasterization.clipped(scan, x, edge, leftx, yLeft, unclip, bottom);
                        continue;
                    }
                    if (!(x0 < leftx && unclip > leftx || unclip < leftx && x0 > leftx)) {
                        if (!(x0 < rightx && unclip > rightx || unclip < rightx && x0 > rightx)) {
                            FontRasterization.clipped(scan, x, edge, x0, top, unclip, bottom);
                            continue;
                        }
                        FontRasterization.clipped(scan, x, edge, x0, top, rightx, yRight);
                        FontRasterization.clipped(scan, x, edge, rightx, yRight, unclip, bottom);
                        continue;
                    }
                    FontRasterization.clipped(scan, x, edge, x0, top, leftx, yLeft);
                    FontRasterization.clipped(scan, x, edge, leftx, yLeft, unclip, bottom);
                }
                continue;
            }
            if (!(x0 < (float)width)) continue;
            if (x0 >= 0.0f) {
                int xx = RecoveredMath.truncateInt(x0);
                FontRasterization.clipped(scan, xx, edge, x0, top, x0, bottom);
                FontRasterization.clippedFill(scan, values, xx + 1, edge, x0, top, x0, bottom);
                continue;
            }
            FontRasterization.clippedFill(scan, values, 0, edge, x0, top, x0, bottom);
        }
    }

    public static void rasterize(byte[] output, int offset, int width, int height, int stride, float flatness, List<Vertex> vertices, float scaleX, float scaleY, float shiftX, float shiftY, int offsetX, int offsetY, boolean invert, Scratch scratch) {
        if (!vertices.isEmpty()) {
            int contourCount = 0;
            for (Vertex v : vertices) {
                if (v.type != 1) continue;
                ++contourCount;
            }
            if (contourCount != 0 && scratch.reserve(contourCount * 4)) {
                float tolerance = flatness / RenderMath.min(scaleY, scaleX);
                flatness = tolerance * tolerance;
                List<List<float[]>> curves = FontRasterization.contours(vertices, flatness);
                int total = 0;
                for (List<float[]> list : curves) {
                    total += list.size();
                }
                if (scratch.reserve(total * 8)) {
                    curves = FontRasterization.contours(vertices, flatness);
                    if (invert) {
                        scaleY = FontRasterization.neg(scaleY);
                    }
                    if (scratch.reserve(total * 20 + 20)) {
                        ArrayList<FontGeometry.Edge> edges = new ArrayList<FontGeometry.Edge>();
                        for (List<float[]> list : curves) {
                            float[] previous = list.get(list.size() - 1);
                            for (float[] point : list) {
                                if (previous[1] != point[1]) {
                                    boolean forward = invert ? previous[1] > point[1] : point[1] > previous[1];
                                    float[] first = forward ? previous : point;
                                    float[] last = forward ? point : previous;
                                    edges.add(new FontGeometry.Edge(first[0] * scaleX + shiftX, first[1] * scaleY + shiftY, last[0] * scaleX + shiftX, last[1] * scaleY + shiftY, forward ? 1 : 0));
                                }
                                previous = point;
                            }
                        }
                        FontGeometry.Edge[] edgeArray = edges.toArray(new FontGeometry.Edge[0]);
                        FontGeometry.sort(edgeArray);
                        if ((width < 65 || scratch.reserve(width * 8 + 4)) && height > 0) {
                            float[] fArray = new float[width];
                            float[] fill = new float[width + 1];
                            ArrayList<Active> active = new ArrayList<Active>();
                            Pool pool = new Pool(scratch);
                            int edgeIndex = 0;
                            float one = FontRasterization.c(2837728);
                            int row = 0;
                            int y = offsetY;
                            while (row < height) {
                                float top = y;
                                float bottom = top + one;
                                Arrays.fill(fArray, 0.0f);
                                Arrays.fill(fill, 0.0f);
                                Iterator it = active.iterator();
                                while (it.hasNext()) {
                                    Active a = (Active)it.next();
                                    if (!(top >= a.end)) continue;
                                    it.remove();
                                    pool.release();
                                }
                                while (edgeIndex < edgeArray.length && bottom >= edgeArray[edgeIndex].y0) {
                                    FontGeometry.Edge e = edgeArray[edgeIndex++];
                                    if (e.y0 == e.y1 || !pool.allocate()) continue;
                                    Active a = new Active();
                                    a.dx = (e.x1 - e.x0) / (e.y1 - e.y0);
                                    a.dy = a.dx == 0.0f ? 0.0f : one / a.dx;
                                    a.x = a.dx * (top - e.y0) + e.x0 - (float)offsetX;
                                    a.direction = FontRasterization.c(e.direction != 0 ? 2837732 : 2837736);
                                    a.start = e.y0;
                                    a.end = e.y1;
                                    if (row == 0 && offsetY != 0 && top > a.end) {
                                        a.end = top;
                                    }
                                    active.add(0, a);
                                }
                                FontRasterization.fill(fArray, fill, active, top, bottom);
                                float sum = 0.0f;
                                for (int x = 0; x < width; ++x) {
                                    float coverage = Float.intBitsToFloat(Float.floatToRawIntBits(fArray[x] + (sum += fill[x])) & RenderConstants.i(2837760));
                                    int value = RecoveredMath.truncateInt(coverage * FontRasterization.c(2837776) + FontRasterization.c(2837744));
                                    if (value >= 255) {
                                        value = 255;
                                    }
                                    output[offset + stride * row + x] = (byte)value;
                                }
                                for (Active a : active) {
                                    a.x = a.dx + a.x;
                                }
                                ++row;
                                ++y;
                            }
                        }
                    }
                }
            }
        }
    }

    private FontRasterization() {
    }

    public strictfp static final class Vertex {
        public short x;
        public short y;
        public short cx;
        public short cy;
        public short cx1;
        public short cy1;
        public int type;

        public Vertex(int type, int x, int y, int cx, int cy, int cx1, int cy1) {
            this.type = type;
            this.x = (short)x;
            this.y = (short)y;
            this.cx = (short)cx;
            this.cy = (short)cy;
            this.cx1 = (short)cx1;
            this.cy1 = (short)cy1;
        }
    }

    public strictfp static final class Scratch {
        /** The budget the recovered TrueType path was written for (a fixed stack buffer). */
        public static final int TRUETYPE_LIMIT = 96001;
        public int used;
        public boolean available = true;
        public final Runnable error;
        public final int limit;

        public Scratch(Runnable error) {
            this(error, TRUETYPE_LIMIT);
        }

        /** Bitmap fonts turn every pixel run into a contour, so resource packs with big font sheets need more room. */
        public Scratch(Runnable error, int limit) {
            this.error = Objects.requireNonNull(error);
            this.limit = limit;
        }

        public boolean reserve(int bytes) {
            int next = this.used + (bytes + 15 & 0xFFFFFFF0);
            if (next >= this.limit || next < 0) {
                this.error.run();
                return false;
            }
            this.used = next;
            return this.available;
        }
    }

    private strictfp static final class Pool {
        final Scratch scratch;
        int remaining;
        int free;

        Pool(Scratch s) {
            this.scratch = s;
        }

        boolean allocate() {
            if (this.free > 0) {
                --this.free;
                return true;
            }
            if (this.remaining > 0) {
                --this.remaining;
                return true;
            }
            if (this.scratch.used >= this.scratch.limit - 25616) {
                this.scratch.error.run();
                return false;
            }
            this.scratch.used += 25616;
            if (!this.scratch.available) {
                return false;
            }
            this.remaining = 799;
            return true;
        }

        void release() {
            ++this.free;
        }
    }

    private strictfp static final class Active {
        float x;
        float dx;
        float dy;
        float direction;
        float start;
        float end;

        private Active() {
        }
    }
}


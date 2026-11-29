package dev.slinky.client.render;

import dev.slinky.client.RecoveredMath;
import dev.slinky.client.render.RecoveredGui;
import dev.slinky.client.render.RenderConstants;
import dev.slinky.client.render.RenderMath;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public strictfp final class FontServices {
    private static float c(int at) {
        return RenderConstants.f(at);
    }

    private static int byteAt(int address) {
        return RenderConstants.i(address & 0xFFFFFFFC) >>> (address & 3) * 8 & 0xFF;
    }

    public static Quad quad(Face face, Glyph glyph, int previous, float scale, float spacing, Cursor cursor, boolean downward, float inverseWidth, float inverseHeight) {
        if (previous != -1) {
            int kern = face.kern(previous, glyph.index);
            float delta = RecoveredMath.truncateInt((float)kern * scale + spacing + FontServices.c(2838228));
            cursor.x += delta;
        }
        float xoff = (short)(glyph.xOffset + 1);
        float yoff = (short)(glyph.yOffset + 1);
        float top = glyph.y0 + 1;
        float bottom = glyph.y1 - 1;
        float left = glyph.x0 + 1;
        float right = glyph.x1 - 1;
        Quad q = new Quad();
        q.x0 = RecoveredGui.floor(xoff + cursor.x);
        q.y0 = RecoveredGui.floor(downward ? cursor.y + yoff : cursor.y - yoff);
        q.x1 = q.x0 + right - left;
        q.y1 = downward ? q.y0 + bottom - top : q.y0 - bottom + top;
        q.s0 = left * inverseWidth;
        q.t0 = top * inverseHeight;
        q.s1 = right * inverseWidth;
        q.t1 = bottom * inverseHeight;
        float advance = RecoveredMath.truncateInt((float)glyph.advance / FontServices.c(2838232) + FontServices.c(2838228));
        cursor.x += advance;
        return q;
    }

    private static float vertical(Face face, boolean downward, int alignment, float size, int ten, int half, int negativeTen, int negativeHalf, boolean sizeFirst) {
        float metric;
        boolean negate = false;
        if ((alignment & 8) != 0) {
            metric = face.ascender();
            negate = !downward;
        } else if ((alignment & 0x10) != 0) {
            metric = (face.ascender() + face.descender()) * FontServices.c(downward ? half : negativeHalf);
        } else {
            if ((alignment & 0x60) != 32) {
                return 0.0f;
            }
            metric = face.descender();
            negate = !downward;
        }
        return (sizeFirst ? size * metric : metric * size) / FontServices.c(negate ? negativeTen : ten);
    }

    public static float bounds(Face face, float x, float y, byte[] text, int end, float fontSize, float blur, float spacing, int alignment, boolean downward, float inverseWidth, float inverseHeight, float[] bounds) {
        int sizeBits = RecoveredMath.truncateInt(fontSize * FontServices.c(2838192));
        float size = (short)sizeBits;
        float minX = x;
        float maxX = x;
        float minY = y += FontServices.vertical(face, downward, alignment, size, 2838192, 2838196, 2838200, 2838204, false);
        float maxY = y;
        float scale = size / FontServices.c(2838192) / (float)face.unitsPerEm();
        Cursor cursor = new Cursor(x, y);
        Utf8 utf8 = new Utf8();
        int previous = -1;
        for (int i = 0; i < end; ++i) {
            if (!utf8.next(text[i])) continue;
            Glyph glyph = face.glyph(utf8.codepoint, sizeBits, (short)RecoveredMath.truncateInt(blur), 1);
            if (glyph == null) {
                previous = -1;
                continue;
            }
            Quad q = FontServices.quad(face, glyph, previous, scale, spacing, cursor, downward, inverseWidth, inverseHeight);
            float low = downward ? q.y0 : q.y1;
            float high = downward ? q.y1 : q.y0;
            minY = RenderMath.min(low, minY);
            maxY = high > maxY ? high : maxY;
            minX = RenderMath.min(q.x0, minX);
            maxX = RenderMath.max(q.x1, maxX);
            previous = glyph.index;
        }
        float advance = cursor.x - x;
        if ((alignment & 1) == 0) {
            if ((alignment & 4) != 0) {
                minX -= advance;
                maxX -= advance;
            } else if ((alignment & 2) != 0) {
                float offset = FontServices.c(2838204) * advance;
                minX += offset;
                maxX += offset;
            }
        }
        if (bounds != null) {
            bounds[0] = minX;
            bounds[1] = minY;
            bounds[2] = maxX;
            bounds[3] = maxY;
        }
        return advance;
    }

    public static float[] lineBounds(Face face, float y, float fontSize, int alignment, boolean downward) {
        float size = (short)RecoveredMath.truncateInt(fontSize * FontServices.c(2838324));
        y += FontServices.vertical(face, downward, alignment, size, 2838324, 2838328, 2838332, 2838336, false);
        if (downward) {
            return new float[]{y -= face.ascender() * size / FontServices.c(2838324), size * face.lineHeight() / FontServices.c(2838324) + y};
        }
        y = face.descender() * size / FontServices.c(2838324) + y;
        return new float[]{y - size * face.lineHeight() / FontServices.c(2838324), y};
    }

    public static int hash(int codepoint) {
        int h = ~(codepoint << 15) + codepoint;
        h ^= h >>> 10;
        h *= 9;
        h ^= h >>> 6;
        h = ~(h << 11) + h;
        h ^= h >>> 16;
        return h & 0xFF;
    }

    private static int blurStep(byte[] pixels, int at, int accumulator, int coefficient) {
        int difference = ((pixels[at] & 0xFF) << 7) - accumulator;
        pixels[at] = (byte)((accumulator += coefficient * difference >> 16) >>> 7);
        return accumulator;
    }

    public static void blur(byte[] pixels, int offset, int width, int height, int stride, int coefficient) {
        for (int pass = 0; pass < 2; ++pass) {
            int a;
            int base;
            for (int x = 0; x < width; ++x) {
                int y;
                base = offset + x;
                a = 0;
                for (y = 1; y < height; ++y) {
                    a = FontServices.blurStep(pixels, base + y * stride, a, coefficient);
                }
                pixels[base + (height - 1) * stride] = 0;
                a = 0;
                for (y = height - 2; y >= 0; --y) {
                    a = FontServices.blurStep(pixels, base + y * stride, a, coefficient);
                }
                pixels[base] = 0;
            }
            for (int y = 0; y < height; ++y) {
                int x;
                base = offset + y * stride;
                a = 0;
                for (x = 1; x < width; ++x) {
                    a = FontServices.blurStep(pixels, base + x, a, coefficient);
                }
                pixels[base + width - 1] = 0;
                a = 0;
                for (x = width - 2; x >= 0; --x) {
                    a = FontServices.blurStep(pixels, base + x, a, coefficient);
                }
                pixels[base] = 0;
            }
        }
    }

    public static float transformScale(float[] matrix, float bias, float quantum, float max, float deviceRatio) {
        float x = (float)StrictMath.sqrt(matrix[0] * matrix[0] + matrix[2] * matrix[2]);
        float y = (float)StrictMath.sqrt(matrix[1] * matrix[1] + matrix[3] * matrix[3]);
        float average = y + x;
        average = average * bias / quantum + bias;
        float quantized = RecoveredMath.truncateInt(average);
        return RenderMath.min(quantized * quantum, max) * deviceRatio;
    }

    public static float canvasBounds(Face face, int font, float x, float y, byte[] text, int end, float fontSize, float blur, float spacing, int alignment, boolean downward, float inverseWidth, float inverseHeight, float[] transform, float deviceRatio, float[] output) {
        if (font == -1) {
            return 0.0f;
        }
        float scale = FontServices.transformScale(transform, FontServices.c(2840336), FontServices.c(2840340), FontServices.c(2840344), deviceRatio);
        float inverse = FontServices.c(2840348) / scale;
        float scaledY = y * scale;
        float result = FontServices.bounds(face, x * scale, scaledY, text, end, fontSize * scale, blur * scale, spacing * scale, alignment, downward, inverseWidth, inverseHeight, output);
        if (output != null) {
            float[] line = FontServices.lineBounds(face, scaledY, fontSize * scale, alignment, downward);
            output[1] = line[0];
            output[3] = line[1];
            for (int i = 0; i < 4; ++i) {
                output[i] = inverse * output[i];
            }
        }
        return inverse * result;
    }

    public static float[][] textVertices(Quad q, float inverse, float[] transform) {
        float y0 = q.y0;
        float y1 = q.y1;
        float t0 = q.t0;
        float t1 = q.t1;
        float determinant = transform[3] * transform[0] - transform[1] * transform[2];
        if (0.0f > determinant) {
            float swap = y0;
            y0 = y1;
            y1 = swap;
            swap = t0;
            t0 = t1;
            t1 = swap;
        }
        float x0 = q.x0 * inverse;
        float x1 = q.x1 * inverse;
        float[] p0 = FontServices.transform(transform, x0, y0 *= inverse);
        float[] p1 = FontServices.transform(transform, x1, y0);
        float[] p2 = FontServices.transform(transform, x1, y1 *= inverse);
        float[] p3 = FontServices.transform(transform, x0, y1);
        return new float[][]{{p0[0], p0[1], q.s0, t0}, {p2[0], p2[1], q.s1, t1}, {p1[0], p1[1], q.s1, t0}, {p0[0], p0[1], q.s0, t0}, {p3[0], p3[1], q.s0, t1}, {p2[0], p2[1], q.s1, t1}};
    }

    private static float[] transform(float[] matrix, float x, float y) {
        return new float[]{x * matrix[0] + y * matrix[2] + matrix[4], x * matrix[1] + y * matrix[3] + matrix[5]};
    }

    public static float drawText(Iterator iterator, float originalX, float scale, float[] transform, TextBackend backend, TextStats stats) {
        int length = iterator.bytes.length;
        int capacity = (length >= 3 ? length : 2) * 6;
        if (!backend.reserve(capacity + 255 & 0x7FFFFF00)) {
            return originalX;
        }
        ArrayList<float[]> vertices = new ArrayList<float[]>();
        Quad quad = new Quad();
        int[] previous = FontServices.iteratorState(iterator);
        float[] previousPosition = new float[]{iterator.cursor.x, iterator.cursor.y};
        float inverse = FontServices.c(2840212) / scale;
        while (iterator.next(quad)) {
            if (iterator.previous == -1) {
                if (!vertices.isEmpty()) {
                    backend.draw(vertices);
                    ++stats.drawCalls;
                    stats.triangles += vertices.size() / 3;
                }
                if (!backend.allocateTextAtlas()) {
                    vertices.clear();
                    break;
                }
                FontServices.restoreIterator(iterator, previous, previousPosition);
                iterator.next(quad);
                vertices.clear();
                if (iterator.previous == -1) break;
            }
            previous = FontServices.iteratorState(iterator);
            previousPosition = new float[]{iterator.cursor.x, iterator.cursor.y};
            if (vertices.size() + 6 > capacity) continue;
            Collections.addAll(vertices, FontServices.textVertices(quad, inverse, transform));
        }
        backend.uploadDirtyTexture();
        backend.draw(vertices);
        ++stats.drawCalls;
        stats.triangles += vertices.size() / 3;
        return iterator.cursor.x / scale;
    }

    private static int[] iteratorState(Iterator i) {
        return new int[]{i.next, i.start, i.previous, i.utf8.state, i.utf8.codepoint, Float.floatToRawIntBits(i.x), Float.floatToRawIntBits(i.y)};
    }

    private static void restoreIterator(Iterator i, int[] state, float[] cursor) {
        i.next = state[0];
        i.start = state[1];
        i.previous = state[2];
        i.utf8.state = state[3];
        i.utf8.codepoint = state[4];
        i.x = Float.intBitsToFloat(state[5]);
        i.y = Float.intBitsToFloat(state[6]);
        i.cursor.x = cursor[0];
        i.cursor.y = cursor[1];
    }

    public strictfp static final class Utf8 {
        public int state;
        public int codepoint;

        public boolean next(int b) {
            int type = FontServices.byteAt(2842960 + (b &= 0xFF));
            this.codepoint = this.state != 0 ? this.codepoint << 6 | b & 0x3F : 255 >>> (type & 0x1F) & b;
            this.state = FontServices.byteAt(2843216 + this.state + type);
            return this.state == 0;
        }
    }

    public strictfp static final class TextStats {
        public int drawCalls;
        public int triangles;
    }

    public static interface TextBackend {
        public boolean reserve(int var1);

        public boolean allocateTextAtlas();

        public void draw(List<float[]> var1);

        public void uploadDirtyTexture();
    }

    public strictfp static final class Quad {
        public float x0;
        public float y0;
        public float x1;
        public float y1;
        public float s0;
        public float t0;
        public float s1;
        public float t1;
    }

    public strictfp static final class Iterator {
        public final Face face;
        public final Cursor cursor;
        public final byte[] bytes;
        public final Utf8 utf8 = new Utf8();
        public int next;
        public int start;
        public int previous = -1;
        public short size;
        public short blur;
        public float scale;
        public float spacing;
        public final int bitmapRequired;
        public float x;
        public float y;
        public final boolean downward;
        public float inverseWidth;
        public float inverseHeight;

        public Iterator(Face face, float x, float y, byte[] text, float fontSize, float blur, float spacing, int alignment, int bitmapRequired, boolean downward, float inverseWidth, float inverseHeight) {
            this.face = face;
            this.bytes = (byte[])text.clone();
            int raw = RecoveredMath.truncateInt(fontSize * FontServices.c(2838236));
            this.size = (short)raw;
            this.blur = (short)RecoveredMath.truncateInt(blur);
            this.scale = (float)raw / FontServices.c(2838236) / (float)face.unitsPerEm();
            this.spacing = spacing;
            this.bitmapRequired = bitmapRequired;
            this.downward = downward;
            this.inverseWidth = inverseWidth;
            this.inverseHeight = inverseHeight;
            if ((alignment & 1) == 0) {
                if ((alignment & 4) != 0) {
                    x -= FontServices.bounds(face, x, y, text, text.length, fontSize, blur, spacing, alignment, downward, inverseWidth, inverseHeight, null);
                } else if ((alignment & 2) != 0) {
                    x += FontServices.bounds(face, x, y, text, text.length, fontSize, blur, spacing, alignment, downward, inverseWidth, inverseHeight, null) * FontServices.c(2838240);
                }
            }
            this.cursor = new Cursor(x, y += FontServices.vertical(face, downward, alignment, this.size, 2838236, 2838244, 2838248, 2838240, true));
            this.x = x;
            this.y = y;
        }

        public boolean next(Quad output) {
            this.start = this.next;
            if (this.next == this.bytes.length) {
                return false;
            }
            do {
                int index = this.next;
                ++this.next;
                if (index >= this.bytes.length || !this.utf8.next(this.bytes[index])) continue;
                this.x = this.cursor.x;
                this.y = this.cursor.y;
                Glyph glyph = this.face.glyph(this.utf8.codepoint, this.size & 0xFFFF, this.blur, this.bitmapRequired);
                if (glyph == null) {
                    this.previous = -1;
                    break;
                }
                Quad q = FontServices.quad(this.face, glyph, this.previous, this.scale, this.spacing, this.cursor, this.downward, this.inverseWidth, this.inverseHeight);
                output.x0 = q.x0;
                output.y0 = q.y0;
                output.x1 = q.x1;
                output.y1 = q.y1;
                output.s0 = q.s0;
                output.t0 = q.t0;
                output.s1 = q.s1;
                output.t1 = q.t1;
                this.previous = glyph.index;
                break;
            } while (this.next != this.bytes.length);
            return true;
        }
    }

    public strictfp static final class Glyph {
        public int index;
        public short x0;
        public short y0;
        public short x1;
        public short y1;
        public short advance;
        public short xOffset;
        public short yOffset;
    }

    public static interface Face {
        public Glyph glyph(int var1, int var2, short var3, int var4);

        public int kern(int var1, int var2);

        public float ascender();

        public float descender();

        public float lineHeight();

        public int unitsPerEm();
    }

    public strictfp static final class Cursor {
        public float x;
        public float y;

        public Cursor(float x, float y) {
            this.x = x;
            this.y = y;
        }
    }

    public strictfp static final class Atlas {
        public final int width;
        public final int height;
        public final List<Node> nodes = new ArrayList<Node>();

        public Atlas(int width, int height) {
            this.width = width;
            this.height = height;
            this.nodes.add(new Node(0, 0, width));
        }

        public int[] add(int w, int h) {
            int count = this.nodes.size();
            int best = -1;
            int bestX = -1;
            int bestY = -1;
            int bestHeight = this.height;
            int bestWidth = this.width;
            for (int index = 0; index < count; ++index) {
                int bottom;
                Node node;
                Node first = this.nodes.get(index);
                short x = first.x;
                if (w + x > this.width) continue;
                int y = first.y;
                int scan = index;
                boolean fit = true;
                for (int remaining = w; remaining > 0; remaining -= node.width) {
                    if (scan >= count) {
                        fit = false;
                        break;
                    }
                    node = this.nodes.get(scan++);
                    if ((y = Math.max(y, node.y)) + h <= this.height) continue;
                    fit = false;
                    break;
                }
                if (!fit || y == -1 || (bottom = y + h) >= bestHeight && (bottom != bestHeight || first.width >= bestWidth)) continue;
                best = index;
                bestX = x;
                bestY = y;
                bestHeight = bottom;
                bestWidth = first.width;
            }
            if (best == -1) {
                return null;
            }
            this.nodes.add(best, new Node(bestX, bestY + h, w));
            int indexx = best + 1;
            while (indexx < this.nodes.size()) {
                Node previous = this.nodes.get(indexx - 1);
                Node current = this.nodes.get(indexx);
                int end = previous.x + previous.width;
                short x = current.x;
                if (end <= x) break;
                current.x = (short)end;
                current.width = (short)(x - end + current.width);
                if (current.width > 0) break;
                this.nodes.remove(indexx);
            }
            int i = 0;
            while (i < this.nodes.size() - 1) {
                Node a = this.nodes.get(i);
                Node b = this.nodes.get(i + 1);
                if (a.y != b.y) {
                    ++i;
                    continue;
                }
                a.width = (short)(a.width + b.width);
                this.nodes.remove(i + 1);
            }
            return new int[]{bestX, bestY};
        }

        public strictfp static final class Node {
            public short x;
            public short y;
            public short width;

            Node(int x, int y, int width) {
                this.x = (short)x;
                this.y = (short)y;
                this.width = (short)width;
            }
        }
    }
}


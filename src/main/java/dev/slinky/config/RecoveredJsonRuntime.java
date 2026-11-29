package dev.slinky.config;

import dev.slinky.config.RecoveredJsonParser;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

public strictfp final class RecoveredJsonRuntime {
    public static final int FALSE = 1;
    public static final int TRUE = 2;
    public static final int NULL = 4;
    public static final int NUMBER = 8;
    public static final int STRING = 16;
    public static final int ARRAY = 32;
    public static final int OBJECT = 64;
    public static final int RAW = 128;
    public static final int REFERENCE = 256;
    public static final int CONSTANT_NAME = 512;

    private RecoveredJsonRuntime() {
    }

    public static byte[] cString(String text) {
        if (text == null) {
            return null;
        }
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        return Arrays.copyOf(bytes, bytes.length + 1);
    }

    public static int stringLength(byte[] text, int offset) {
        int end;
        for (end = offset; end < text.length && text[end] != 0; ++end) {
        }
        if (end == text.length) {
            throw new IllegalArgumentException("C string lacks terminator");
        }
        return end - offset;
    }

    public static String utf8CString(byte[] text) {
        return text == null ? null : new String(text, 0, RecoveredJsonRuntime.stringLength(text, 0), StandardCharsets.UTF_8);
    }

    static Node newItem(Allocator allocator) {
        Node item = allocator.allocateNode();
        if (item != null) {
            item.child = null;
            item.previous = null;
            item.next = null;
            item.integerPadding = 0;
            item.valueInteger = 0;
            item.typePadding = 0;
            item.type = 0;
            item.name = null;
            item.valueString = null;
            item.valueNumber = 0.0;
        }
        return item;
    }

    private static Node create(int type, Context context) {
        Node item = RecoveredJsonRuntime.newItem(context.allocator);
        if (item != null) {
            item.type = type;
        }
        return item;
    }

    private static byte[] duplicate(byte[] text, Context context) {
        int size = RecoveredJsonRuntime.stringLength(text, 0) + 1;
        byte[] copy = context.allocator.allocateBytes(size);
        if (copy != null) {
            System.arraycopy(text, 0, copy, 0, size);
        }
        return copy;
    }

    private static Node finishNamed(Node parent, byte[] name, Node item, Context context) {
        if (RecoveredJsonRuntime.attachName_4e5b0(parent, name, item, context) != 0) {
            return item;
        }
        RecoveredJsonRuntime.deleteTree_4d240(item, context);
        return null;
    }

    public static void deleteTree_4d240(Node item, Context context) {
        while (item != null) {
            Node current = item;
            item = item.next;
            int flags = current.type;
            if ((flags & 0x100) == 0 && current.child != null) {
                RecoveredJsonRuntime.deleteTree_4d240(current.child, context);
                flags = current.type;
            }
            if ((flags & 0x100) == 0 && current.valueString != null) {
                context.allocator.release(current.valueString);
                flags = current.type;
            }
            if ((flags & 0x200) == 0 && current.name != null) {
                context.allocator.release(current.name);
            }
            context.allocator.release(current);
        }
    }

    public static void releaseText_4d3b0(Object text, Context context) {
        context.allocator.release(text);
    }

    public static int append_4e560(Node parent, Node item) {
        if (parent != item && parent != null && item != null) {
            Node head = parent.child;
            if (head == null) {
                parent.child = item;
                item.previous = item;
                item.next = null;
            } else if (head.previous != null) {
                Node tail = head.previous;
                tail.next = item;
                item.previous = tail;
                head.previous = item;
            }
            return 1;
        }
        return 0;
    }

    public static int attachName_4e5b0(Node parent, byte[] name, Node item, Context context) {
        if (parent != item && parent != null && name != null && item != null) {
            byte[] copy = RecoveredJsonRuntime.duplicate(name, context);
            if (copy == null) {
                return 0;
            }
            int flags = item.type & 0xFFFFFDFF;
            if ((item.type & 0x200) == 0 && item.name != null) {
                context.allocator.release(item.name);
            }
            item.name = copy;
            item.type = flags;
            return RecoveredJsonRuntime.append_4e560(parent, item);
        }
        return 0;
    }

    public static Node createObject_4f590(Context context) {
        return RecoveredJsonRuntime.create(64, context);
    }

    public static Node writeObject_4f480(Node parent, byte[] name, Context context) {
        return RecoveredJsonRuntime.finishNamed(parent, name, RecoveredJsonRuntime.create(64, context), context);
    }

    public static Node writeArray_4f5d0(Node parent, byte[] name, Context context) {
        return RecoveredJsonRuntime.finishNamed(parent, name, RecoveredJsonRuntime.create(32, context), context);
    }

    public static Node writeBoolean_4ed40(Node parent, byte[] name, int value, Context context) {
        return RecoveredJsonRuntime.finishNamed(parent, name, RecoveredJsonRuntime.create(value == 0 ? 1 : 2, context), context);
    }

    public static Node writeNumber_4eeb0(Node parent, byte[] name, double value, Context context) {
        Node item = RecoveredJsonRuntime.create(8, context);
        if (item != null) {
            item.valueNumber = value;
            item.valueInteger = RecoveredJsonRuntime.saturatedInteger(value);
        }
        return RecoveredJsonRuntime.finishNamed(parent, name, item, context);
    }

    public static Node writeString_4f080(Node parent, byte[] name, byte[] value, Context context) {
        Node item = RecoveredJsonRuntime.create(16, context);
        if (item != null) {
            byte[] byArray = item.valueString = value == null ? null : RecoveredJsonRuntime.duplicate(value, context);
            if (item.valueString == null) {
                RecoveredJsonRuntime.deleteTree_4d240(item, context);
                item = null;
            }
        }
        return RecoveredJsonRuntime.finishNamed(parent, name, item, context);
    }

    static int saturatedInteger(double value) {
        if (value >= 2.147483647E9) {
            return Integer.MAX_VALUE;
        }
        if (-2.147483648E9 >= value) {
            return Integer.MIN_VALUE;
        }
        return Double.isNaN(value) ? Integer.MIN_VALUE : (int)value;
    }

    public static Node lookup_4e4d0(Node parent, byte[] name, Context context) {
        if (parent != null && name != null) {
            Node child = parent.child;
            while (child != null) {
                if (child.name == null) {
                    return null;
                }
                if (context.comparisons.compareCString(name, child.name) == 0) {
                    return child;
                }
                child = child.next;
            }
            return null;
        }
        return null;
    }

    public static int isNumber_4d150(Node item) {
        return item != null && (item.type & 0xFF) == 8 ? 1 : 0;
    }

    public static int isTrue_508c0(Node item) {
        return item != null && (item.type & 0xFF) == 2 ? 1 : 0;
    }

    public static byte[] printCompact_4dbe0(Node root, Context context) {
        return RecoveredJsonRuntime.printAllocated_4dad0(root, 0, context);
    }

    public static byte[] printAllocated_4dad0(Node root, int formatted, Context context) {
        byte[] initial = context.allocator.allocateBytes(256L);
        PrintBuffer buffer = new PrintBuffer(initial, 256L, context);
        buffer.formatted = formatted;
        if (initial == null) {
            return null;
        }
        if (RecoveredJsonRuntime.printValue_4dc80(root, buffer, context) != 0) {
            RecoveredJsonRuntime.updateOffset(buffer);
            byte[] old = buffer.memory;
            Resizer finalResizer = context.resizer;
            if (finalResizer != null) {
                byte[] result = finalResizer.resize(old, buffer.offset + 1L);
                if (result != null) {
                    return result;
                }
            } else {
                byte[] result = context.allocator.allocateBytes(buffer.offset + 1L);
                if (result != null) {
                    System.arraycopy(old, 0, result, 0, (int)Math.min(buffer.capacity, buffer.offset + 1L));
                    result[(int)buffer.offset] = 0;
                    context.allocator.release(old);
                    return result;
                }
            }
        }
        if (buffer.memory != null) {
            context.allocator.release(buffer.memory);
        }
        return null;
    }

    public static PrintSlice reserve_51400(PrintBuffer buffer, long required, Context context) {
        byte[] old = buffer.memory;
        if (old == null) {
            return null;
        }
        long capacity = buffer.capacity;
        if ((capacity == 0L || Long.compareUnsigned(buffer.offset, capacity) < 0) && Long.compareUnsigned(required, Integer.MAX_VALUE) <= 0) {
            byte[] next;
            long size = required + buffer.offset + 1L;
            if (Long.compareUnsigned(size, capacity) <= 0) {
                return new PrintSlice(old, buffer.offset);
            }
            if (buffer.noAllocation != 0) {
                return null;
            }
            if (Long.compareUnsigned(size, 0x40000000L) >= 0) {
                if (size >>> 31 != 0L) {
                    return null;
                }
                size = Integer.MAX_VALUE;
            } else {
                size *= 2L;
            }
            if (buffer.resize != null) {
                next = buffer.resize.resize(old, size);
            } else {
                next = buffer.allocate.allocateBytes(size);
                if (next != null) {
                    System.arraycopy(buffer.memory, 0, next, 0, (int)(buffer.offset + 1L));
                    buffer.release.release(buffer.memory);
                }
            }
            if (next == null) {
                buffer.release.release(buffer.memory);
                buffer.memory = null;
                buffer.capacity = 0L;
                return null;
            }
            buffer.capacity = size;
            buffer.memory = next;
            return new PrintSlice(next, buffer.offset);
        }
        return null;
    }

    private static long stringPrintRequiredSize(long length, long extra) {
        return length + extra + 3L;
    }

    public static int printString_514f0(byte[] string, PrintBuffer buffer, Context context) {
        byte[] memory = null;
        int start = 0;
        int inputLength = 0;
        int closingQuote = 0;
        int terminator = 0;
        if (string == null) {
            PrintSlice out = RecoveredJsonRuntime.reserve_51400(buffer, 3L, context);
            if (out == null) {
                return 0;
            }
            out.memory[out.offset] = 34;
            out.memory[out.offset + 1] = 34;
            out.memory[out.offset + 2] = 0;
            return 1;
        }
        long length = 0L;
        long extra = 0L;
        while (true) {
            block18: {
                int value;
                block19: {
                    block21: {
                        block20: {
                            block17: {
                                if ((value = string[Math.toIntExact(length)] & 0xFF) > 34 || (17179883264L >>> value & 1L) == 0L) break block17;
                                ++extra;
                                break block18;
                            }
                            if (value != 0) break block19;
                            PrintSlice out = RecoveredJsonRuntime.reserve_51400(buffer, RecoveredJsonRuntime.stringPrintRequiredSize(length, extra), context);
                            if (out == null) {
                                return 0;
                            }
                            memory = out.memory;
                            start = out.offset;
                            inputLength = Math.toIntExact(length);
                            closingQuote = Math.toIntExact((long)start + length + extra + 1L);
                            terminator = Math.toIntExact((long)start + length + extra + 2L);
                            memory[start] = 34;
                            if (extra != 0L) break block20;
                            System.arraycopy(string, 0, memory, start + 1, inputLength);
                            break block21;
                        }
                        int cursor = start;
                        int i = 0;
                        while (string[i] != 0) {
                            block23: {
                                int escaped;
                                int valuex;
                                block22: {
                                    valuex = string[i] & 0xFF;
                                    if (valuex < 32 || valuex == 34 || valuex == 92) break block22;
                                    memory[++cursor] = (byte)valuex;
                                    break block23;
                                }
                                memory[cursor + 1] = 92;
                                switch (valuex) {
                                    case 8: {
                                        escaped = 98;
                                        break;
                                    }
                                    case 9: {
                                        escaped = 116;
                                        break;
                                    }
                                    case 10: {
                                        escaped = 110;
                                        break;
                                    }
                                    case 12: {
                                        escaped = 102;
                                        break;
                                    }
                                    case 13: {
                                        escaped = 114;
                                        break;
                                    }
                                    case 34: {
                                        escaped = 34;
                                        break;
                                    }
                                    case 92: {
                                        escaped = 92;
                                        break;
                                    }
                                    default: {
                                        FormattedNumber result = context.numbers.format("u%04x", valuex);
                                        int width = RecoveredJsonRuntime.stringLength(result.text, 0) + 1;
                                        System.arraycopy(result.text, 0, memory, cursor + 2, width);
                                        cursor += 6;
                                        break block23;
                                    }
                                }
                                memory[cursor + 2] = (byte)escaped;
                                cursor += 2;
                            }
                            ++i;
                        }
                    }
                    memory[closingQuote] = 34;
                    memory[terminator] = 0;
                    return 1;
                }
                if (value == 92) {
                    ++extra;
                } else if (value < 32) {
                    extra += 5L;
                }
            }
            ++length;
        }
    }

    private static void updateOffset(PrintBuffer buffer) {
        if (buffer.memory != null) {
            buffer.offset += (long)RecoveredJsonRuntime.stringLength(buffer.memory, (int)buffer.offset);
        }
    }

    private static int printNumber(Node item, PrintBuffer buffer, Context context) {
        FormattedNumber text;
        double value = item.valueNumber;
        int decimal = context.numbers.decimalPoint() & 0xFF;
        if ((Double.doubleToRawLongBits(value) & Long.MAX_VALUE) >= 0x7FF0000000000000L) {
            text = new FormattedNumber(RecoveredJsonRuntime.cString("null"), 4);
        } else if (value == (double)item.valueInteger) {
            text = context.numbers.format("%d", Integer.toUnsignedLong(item.valueInteger));
        } else {
            text = context.numbers.format("%1.15g", Double.doubleToRawLongBits(value));
            ScannedNumber scanned = context.numbers.scan(text.text, "%lg");
            double maximum = RecoveredJsonRuntime.sseMaximum(Math.abs(scanned.value), Math.abs(value));
            double error = Math.abs(scanned.value - value);
            double tolerance = maximum * Double.longBitsToDouble(4372995238176751616L);
            if (scanned.count != 1 || !(tolerance >= error)) {
                text = context.numbers.format("%1.17g", Double.doubleToRawLongBits(value));
            }
        }
        if (Integer.compareUnsigned(text.length, 25) > 0) {
            return 0;
        }
        PrintSlice out = RecoveredJsonRuntime.reserve_51400(buffer, (long)text.length + 1L, context);
        if (out == null) {
            return 0;
        }
        for (int i = 0; i < text.length; ++i) {
            out.memory[out.offset + i] = (text.text[i] & 0xFF) == decimal ? 46 : text.text[i];
        }
        out.memory[out.offset + text.length] = 0;
        buffer.offset += (long)text.length;
        return 1;
    }

    private static double sseMaximum(double left, double right) {
        return !Double.isNaN(left) && !Double.isNaN(right) && !(left <= right) ? left : right;
    }

    public static int printValue_4dc80(Node item, PrintBuffer buffer, Context context) {
        if (item == null) {
            return 0;
        }
        int type = item.type & 0xFF;
        if (type != 1 && type != 2 && type != 4) {
            if (type == 8) {
                return RecoveredJsonRuntime.printNumber(item, buffer, context);
            }
            if (type == 16) {
                return RecoveredJsonRuntime.printString_514f0(item.valueString, buffer, context);
            }
            if (type == 128) {
                if (item.valueString == null) {
                    return 0;
                }
                int length = RecoveredJsonRuntime.stringLength(item.valueString, 0) + 1;
                PrintSlice out = RecoveredJsonRuntime.reserve_51400(buffer, length, context);
                if (out == null) {
                    return 0;
                }
                System.arraycopy(item.valueString, 0, out.memory, out.offset, length);
                return 1;
            }
            if (type == 32) {
                return RecoveredJsonRuntime.printArray(item, buffer, context);
            }
            return type == 64 ? RecoveredJsonRuntime.printObject(item, buffer, context) : 0;
        }
        byte[] literal = RecoveredJsonRuntime.cString(type == 1 ? "false" : (type == 2 ? "true" : "null"));
        PrintSlice out = RecoveredJsonRuntime.reserve_51400(buffer, literal.length, context);
        if (out == null) {
            return 0;
        }
        System.arraycopy(literal, 0, out.memory, out.offset, literal.length);
        return 1;
    }

    private static int printArray(Node item, PrintBuffer buffer, Context context) {
        Node child = item.child;
        PrintSlice out = RecoveredJsonRuntime.reserve_51400(buffer, 1L, context);
        if (out == null) {
            return 0;
        }
        out.memory[out.offset] = 91;
        ++buffer.offset;
        ++buffer.depth;
        while (child != null) {
            if (RecoveredJsonRuntime.printValue_4dc80(child, buffer, context) == 0) {
                return 0;
            }
            RecoveredJsonRuntime.updateOffset(buffer);
            if (child.next == null) break;
            int compact = buffer.formatted == 0 ? 1 : 0;
            out = RecoveredJsonRuntime.reserve_51400(buffer, compact ^ 3, context);
            if (out == null) {
                return 0;
            }
            out.memory[out.offset] = 44;
            out.memory[out.offset + 1] = 0;
            if (buffer.formatted != 0) {
                out.memory[out.offset + 1] = 32;
                out.memory[out.offset + 2] = 0;
            }
            buffer.offset += (long)(2 - compact);
            child = child.next;
        }
        if ((out = RecoveredJsonRuntime.reserve_51400(buffer, 2L, context)) == null) {
            return 0;
        }
        out.memory[out.offset] = 93;
        out.memory[out.offset + 1] = 0;
        --buffer.depth;
        return 1;
    }

    private static int printObject(Node item, PrintBuffer buffer, Context context) {
        Node child = item.child;
        int compact = buffer.formatted == 0 ? 1 : 0;
        PrintSlice out = RecoveredJsonRuntime.reserve_51400(buffer, compact ^ 3, context);
        if (out == null) {
            return 0;
        }
        out.memory[out.offset] = 123;
        ++buffer.depth;
        if (buffer.formatted != 0) {
            out.memory[out.offset + 1] = 10;
        }
        buffer.offset += (long)(2 - compact);
        while (child != null) {
            if (buffer.formatted != 0) {
                out = RecoveredJsonRuntime.reserve_51400(buffer, buffer.depth, context);
                if (out == null) {
                    return 0;
                }
                Arrays.fill(out.memory, out.offset, out.offset + (int)buffer.depth, (byte)9);
                buffer.offset += buffer.depth;
            }
            if (RecoveredJsonRuntime.printString_514f0(child.name, buffer, context) == 0) {
                return 0;
            }
            RecoveredJsonRuntime.updateOffset(buffer);
            long colonWidth = Integer.compareUnsigned(buffer.formatted, 1) >= 0 ? 2L : 1L;
            out = RecoveredJsonRuntime.reserve_51400(buffer, colonWidth, context);
            if (out == null) {
                return 0;
            }
            out.memory[out.offset] = 58;
            if (buffer.formatted != 0) {
                out.memory[out.offset + 1] = 9;
            }
            buffer.offset += colonWidth;
            if (RecoveredJsonRuntime.printValue_4dc80(child, buffer, context) == 0) {
                return 0;
            }
            RecoveredJsonRuntime.updateOffset(buffer);
            long suffixWidth = (child.next != null ? 1 : 0) + (Integer.compareUnsigned(buffer.formatted, 1) >= 0 ? 1 : 0);
            out = RecoveredJsonRuntime.reserve_51400(buffer, suffixWidth + 1L, context);
            if (out == null) {
                return 0;
            }
            int cursor = out.offset;
            if (child.next != null) {
                out.memory[cursor++] = 44;
            }
            if (buffer.formatted != 0) {
                out.memory[cursor++] = 10;
            }
            out.memory[cursor] = 0;
            buffer.offset += suffixWidth;
            child = child.next;
        }
        out = RecoveredJsonRuntime.reserve_51400(buffer, buffer.formatted != 0 ? buffer.depth + 1L : 2L, context);
        if (out == null) {
            return 0;
        }
        int cursorx = out.offset;
        if (buffer.formatted != 0 && buffer.depth != 1L) {
            long count = 0L;
            do {
                out.memory[cursorx++] = 9;
            } while (++count < buffer.depth - 1L);
        }
        out.memory[cursorx] = 125;
        out.memory[cursorx + 1] = 0;
        --buffer.depth;
        return 1;
    }

    public strictfp static final class ScannedNumber {
        public final int count;
        public final double value;

        public ScannedNumber(int count, double value) {
            this.count = count;
            this.value = value;
        }
    }

    public static interface Resizer {
        public byte[] resize(byte[] var1, long var2);
    }

    public strictfp static final class PrintSlice {
        public final byte[] memory;
        public final int offset;

        private PrintSlice(byte[] memory, long offset) {
            this.memory = memory;
            this.offset = Math.toIntExact(offset);
        }
    }

    public strictfp static final class PrintBuffer {
        public byte[] memory;
        public long capacity;
        public long offset;
        public long depth;
        public int noAllocation;
        public int formatted;
        public Allocator allocate;
        public Allocator release;
        public Resizer resize;

        public PrintBuffer(byte[] memory, long capacity, Context context) {
            this.memory = memory;
            this.capacity = capacity;
            this.allocate = context.allocator;
            this.release = context.allocator;
            this.resize = context.resizer;
        }
    }

    public strictfp static final class ParsedNumber {
        public final double value;
        public final int consumed;

        public ParsedNumber(double value, int consumed) {
            this.value = value;
            this.consumed = consumed;
        }
    }

    public static interface NumberServices {
        public int decimalPoint();

        public FormattedNumber format(String var1, long var2);

        public ScannedNumber scan(byte[] var1, String var2);

        public ParsedNumber parse(byte[] var1);
    }

    public strictfp static final class Node {
        public Node next;
        public Node previous;
        public Node child;
        public int type;
        public int typePadding;
        public int valueInteger;
        public int integerPadding;
        public byte[] valueString;
        public byte[] name;
        public double valueNumber;
    }

    public strictfp static final class FormattedNumber {
        public final byte[] text;
        public final int length;

        public FormattedNumber(byte[] text, int length) {
            this.text = text;
            this.length = length;
        }
    }

    public static interface ExternalInvoker {
        public Object invoke(int var1, Object[] var2);
    }

    public strictfp static final class Context {
        public Allocator allocator;
        public Resizer resizer;
        public NumberServices numbers;
        public ByteComparisons comparisons;
        public ExternalInvoker external;
        public byte[] errorContent;
        public long errorOffset;

        public Context(Allocator allocator, Resizer resizer, NumberServices numbers, ByteComparisons comparisons) {
            if (allocator == null || numbers == null || comparisons == null) {
                throw new NullPointerException("JSON caller services");
            }
            this.allocator = allocator;
            this.resizer = resizer;
            this.numbers = numbers;
            this.comparisons = comparisons;
        }

        public Object invoke(int target, Object ... arguments) {
            Object[] a = new Object[5];
            if (arguments != null) {
                System.arraycopy(arguments, 0, a, 0, Math.min(arguments.length, a.length));
            }
            switch (target) {
                case 315728: {
                    return RecoveredJsonRuntime.isNumber_4d150((Node)a[0]);
                }
                case 315968: {
                    RecoveredJsonRuntime.deleteTree_4d240((Node)a[0], this);
                    return null;
                }
                case 316336: {
                    RecoveredJsonRuntime.releaseText_4d3b0(a[0], this);
                    return null;
                }
                case 316432: {
                    return RecoveredJsonParser.parseLength_4d410((byte[])a[0], Context.word(a[1]), (RecoveredJsonParser.ParseEnd)a[2], (int)Context.word(a[3]), this);
                }
                case 316928: {
                    return RecoveredJsonParser.parseValue_4d600((Node)a[0], (RecoveredJsonParser.ParseBuffer)a[1], this);
                }
                case 317952: {
                    RecoveredJsonParser.skipWhitespace_4da00((RecoveredJsonParser.ParseBuffer)a[0]);
                    return null;
                }
                case 318064: {
                    return RecoveredJsonParser.parse_4da70((byte[])a[0], this);
                }
                case 318160: {
                    return RecoveredJsonRuntime.printAllocated_4dad0((Node)a[0], (int)Context.word(a[1]), this);
                }
                case 318432: {
                    return RecoveredJsonRuntime.printCompact_4dbe0((Node)a[0], this);
                }
                case 318592: {
                    return RecoveredJsonRuntime.printValue_4dc80((Node)a[0], (PrintBuffer)a[1], this);
                }
                case 320720: {
                    return RecoveredJsonRuntime.lookup_4e4d0((Node)a[0], (byte[])a[1], this);
                }
                case 320864: {
                    return RecoveredJsonRuntime.append_4e560((Node)a[0], (Node)a[1]);
                }
                case 320944: {
                    return RecoveredJsonRuntime.attachName_4e5b0((Node)a[0], (byte[])a[1], (Node)a[2], this);
                }
                case 322880: {
                    return RecoveredJsonRuntime.writeBoolean_4ed40((Node)a[0], (byte[])a[1], (int)Context.word(a[2]), this);
                }
                case 323248: {
                    return RecoveredJsonRuntime.writeNumber_4eeb0((Node)a[0], (byte[])a[1], Double.longBitsToDouble(Context.word(a[2])), this);
                }
                case 323712: {
                    return RecoveredJsonRuntime.writeString_4f080((Node)a[0], (byte[])a[1], (byte[])a[2], this);
                }
                case 324736: {
                    return RecoveredJsonRuntime.writeObject_4f480((Node)a[0], (byte[])a[1], this);
                }
                case 325008: {
                    return RecoveredJsonRuntime.createObject_4f590(this);
                }
                case 325072: {
                    return RecoveredJsonRuntime.writeArray_4f5d0((Node)a[0], (byte[])a[1], this);
                }
                case 329920: {
                    return RecoveredJsonRuntime.isTrue_508c0((Node)a[0]);
                }
                case 330592: {
                    return RecoveredJsonParser.parseString_50b60((Node)a[0], (RecoveredJsonParser.ParseBuffer)a[1], this);
                }
                case 331776: {
                    return RecoveredJsonParser.parseObject_51000((Node)a[0], (RecoveredJsonParser.ParseBuffer)a[1], this);
                }
                case 332560: {
                    return RecoveredJsonParser.parseHex_51310((byte[])a[0], 0);
                }
                case 332800: {
                    return RecoveredJsonRuntime.reserve_51400((PrintBuffer)a[0], Context.word(a[1]), this);
                }
                case 333040: {
                    return RecoveredJsonRuntime.printString_514f0((byte[])a[0], (PrintBuffer)a[1], this);
                }
            }
            if (this.external == null) {
                throw new UnsupportedOperationException("Unbound JSON target " + target);
            }
            return this.external.invoke(target, arguments);
        }

        private static long word(Object argument) {
            return argument == null ? 0L : ((Number)argument).longValue();
        }
    }

    public static interface ByteComparisons {
        public int compareCString(byte[] var1, byte[] var2);

        public int compareBytes(byte[] var1, int var2, byte[] var3, int var4);
    }

    public static interface Allocator {
        public Node allocateNode();

        public byte[] allocateBytes(long var1);

        public void release(Object var1);
    }
}


package dev.slinky.inject;

import java.lang.reflect.Method;

public final class Reflect {
    private Reflect() {
    }

    public static String descriptor(Method method) {
        StringBuilder builder = new StringBuilder("(");
        for (Class<?> parameter : method.getParameterTypes()) {
            builder.append(Reflect.descriptor(parameter));
        }
        return builder.append(')').append(Reflect.descriptor(method.getReturnType())).toString();
    }

    public static String descriptor(Class<?> type) {
        if (type.isArray()) {
            return type.getName().replace('.', '/');
        }
        if (type.isPrimitive()) {
            if (type == Integer.TYPE) {
                return "I";
            }
            if (type == Void.TYPE) {
                return "V";
            }
            if (type == Boolean.TYPE) {
                return "Z";
            }
            if (type == Byte.TYPE) {
                return "B";
            }
            if (type == Character.TYPE) {
                return "C";
            }
            if (type == Short.TYPE) {
                return "S";
            }
            if (type == Double.TYPE) {
                return "D";
            }
            return type == Float.TYPE ? "F" : "J";
        }
        return "L" + type.getName().replace('.', '/') + ";";
    }
}


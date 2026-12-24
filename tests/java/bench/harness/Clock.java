package harness;

/** The time every class under test sees: Launcher sends their System.nanoTime() calls here. */
public final class Clock {
    private static long nanos = 1_000_000_000L;   // the page starts at 1 s too, because PIDController treats 0 as "not started"

    private Clock() {}

    public static long nanoTime() { return nanos; }
    public static long currentTimeMillis() { return nanos / 1_000_000L; }
    static void set(long value) { nanos = value; }
}

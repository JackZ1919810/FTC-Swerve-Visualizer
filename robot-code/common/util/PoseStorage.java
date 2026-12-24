package org.firstinspires.ftc.teamcode.util;

/* Auto -> TeleOp pose. Static: survives OpMode switches, not an app restart. */
public final class PoseStorage {
    private static Pose2d pose = null;
    private static boolean red = true;

    private PoseStorage() {}

    public static void save(Pose2d robotPose, boolean redAlliance) {
        pose = robotPose;
        red = redAlliance;
    }

    public static boolean hasPose() {
        return pose != null;
    }

    /** Given out once. */
    public static Pose2d take() {
        Pose2d saved = pose;
        pose = null;
        return saved;
    }

    /** Last Auto's alliance; red by default. */
    public static boolean isRed() {
        return red;
    }
}

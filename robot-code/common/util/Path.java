package org.firstinspires.ftc.teamcode.util;

import java.util.ArrayList;
import java.util.List;

/** Straight segments between waypoints (m, rad). */
public class Path {
    private static final double MIN_SEGMENT_M = 0.001; // merge closer points

    private final Pose2d[] points;
    private final double[] cumLength; // distance to each point
    private final double totalLength;

    public Path(Pose2d... waypoints) {
        List<Pose2d> kept = new ArrayList<>();
        for (Pose2d p : waypoints) {
            Pose2d last = kept.isEmpty() ? null : kept.get(kept.size() - 1);
            if (last != null && Math.hypot(p.x - last.x, p.y - last.y) < MIN_SEGMENT_M) {
                kept.set(kept.size() - 1, p);  // same spot: later heading wins
            } else {
                kept.add(p);
            }
        }
        points = kept.toArray(new Pose2d[0]);

        cumLength = new double[points.length];
        for (int i = 1; i < points.length; i++) {
            cumLength[i] = cumLength[i - 1] + xy(i).getDistance(xy(i - 1));
        }
        totalLength = cumLength[points.length - 1];
    }

    public int numSegments() { return points.length - 1; }
    public double getTotalLength() {return totalLength; }
    public Pose2d getEnd() { return points[points.length - 1]; }
    public Translation2d xy(int i) { return new Translation2d(points[i].x, points[i].y); }

    /** Segment containing s. */
    private int segmentAt(double s) {
        int i = 0;
        while (i < numSegments() - 1 && cumLength[i + 1] < s) i++;
        return  i;
    }

    /** Fraction of segment i at s. */
    private double fractionAt(int i, double s){
        return (s - cumLength[i]) / (cumLength[i + 1] - cumLength[i]);
    }

    /** Point at distance s. */
    public Translation2d pointAt(double s){
        if (numSegments() == 0) return  xy(0);
        s = Math.max(0, Math.min(totalLength, s));
        int i = segmentAt(s);
        return xy(i).plus(xy(i + 1).minus(xy(i)).times(fractionAt(i, s)));
    }

    /** Heading at s, short way between waypoints. */
    public double headingAt(double s) {
        if (numSegments() == 0) return points[0].heading.getRadians();
        s = Math.max(0, Math.min(totalLength, s));
        int i = segmentAt(s);
        double turn = points[i + 1].heading.minus(points[i].heading).getRadians();
        return new Rotation2d(points[i].heading.getRadians() + fractionAt(i, s) * turn).getRadians();
    }

    /** Closest point, searching startSeg and the next. */
    public Projection projection(Translation2d robot, int startSeg){
        if (numSegments() == 0) return new Projection(0,0, robot.getDistance(xy(0)));

        int lastSeg = Math.min(startSeg + 1, numSegments() - 1);
        int bestSeg = startSeg;
        double bestT = 0,
                bestDist = Double.POSITIVE_INFINITY;

        for (int i = startSeg; i <= lastSeg; i++){
            Translation2d a = xy(i);
            Translation2d d = xy(i + 1).minus(a);
            double t = robot.minus(a).dot(d) / d.dot(d);
            t = Math.max(0, Math.min(1,t));
            double dist = robot.getDistance(a.plus(d.times(t)));
            if (dist < bestDist) {
                bestDist = dist;
                bestSeg = i;
                bestT = t;
            }
        }
        double s = cumLength[bestSeg] + bestT * (cumLength[bestSeg + 1] - cumLength[bestSeg]);
        return new Projection(s, bestSeg, bestDist);
    }

    public static class Projection {
        public final double s; // m along the path
        public final int segment;
        public final double distance; // cross-track (m)

        Projection(double s, int segment, double distance){
            this.s = s;
            this.segment = segment;
            this.distance = distance;
        }
    }
}

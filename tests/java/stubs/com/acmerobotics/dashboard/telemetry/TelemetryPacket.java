package com.acmerobotics.dashboard.telemetry;

import com.acmerobotics.dashboard.canvas.Canvas;

public class TelemetryPacket {
    private final Canvas canvas = new Canvas();

    public void put(String key, Object value) {}
    public Canvas fieldOverlay() { return canvas; }
}

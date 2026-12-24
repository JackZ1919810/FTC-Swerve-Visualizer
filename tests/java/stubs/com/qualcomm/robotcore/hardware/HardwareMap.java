package com.qualcomm.robotcore.hardware;

import java.util.HashMap;
import java.util.Map;

public class HardwareMap {
    public final Map<String, Object> devices = new HashMap<>();

    public <T> T get(Class<? extends T> type, String name) {
        return type.cast(devices.get(name));
    }
}

#pragma once

#include "config.h"

// ============================================================================
// 60-Slot Offline RAM Ring Buffer (~10 min at 10s cadence, ~2 KB SRAM)
// ============================================================================
class OfflineQueue {
 public:
  void enqueue(const TelemetryFrame &frame) {
    slots_[tail_] = {
      frame.tsMs,
      frame.isNtp,
      false,
      isnan(frame.voltage) ? 0.0f : frame.voltage,
      isnan(frame.current) ? 0.0f : frame.current,
      isnan(frame.power) ? 0.0f : frame.power,
      isnan(frame.energy) ? 0.0f : frame.energy,
      isnan(frame.frequency) ? 60.0f : frame.frequency,
      isnan(frame.pf) ? 0.0f : frame.pf
    };

    tail_ = (tail_ + 1) % OFFLINE_QUEUE_CAP;
    if (count_ < OFFLINE_QUEUE_CAP) {
      count_++;
    } else {
      head_ = (head_ + 1) % OFFLINE_QUEUE_CAP;  // Overwrite oldest when full
    }
    publishCount();
  }

  void maybeEnqueue(const TelemetryFrame &frame) {
    if (frame.pzemInvalid) return;
    const unsigned long now = millis();
    if (now - lastBufferMs_ < OFFLINE_BUFFER_INTERVAL_MS) return;
    lastBufferMs_ = now;
    enqueue(frame);
  }

  bool peek(TelemetryFrame &outFrame) const {
    if (count_ == 0) return false;
    outFrame = slots_[head_];
    return true;
  }

  void commitDequeue() {
    if (count_ == 0) return;
    head_ = (head_ + 1) % OFFLINE_QUEUE_CAP;
    count_--;
    publishCount();
  }

  size_t size() const { return count_; }

 private:
  void publishCount() const {
    portENTER_CRITICAL(&stateMux);
    sharedState.offlineCount = count_;
    portEXIT_CRITICAL(&stateMux);
  }

  TelemetryFrame slots_[OFFLINE_QUEUE_CAP] = {};
  size_t head_ = 0;
  size_t tail_ = 0;
  size_t count_ = 0;
  unsigned long lastBufferMs_ = 0;
};

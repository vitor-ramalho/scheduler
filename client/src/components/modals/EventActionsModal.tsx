"use client";

import React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useTranslations } from "next-intl";
import { Clock, User } from "lucide-react";
import { fmtTime } from "@/utils/dateUtils";

interface EventActionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  event: {
    id: string;
    clientName: string;
    start: Date;
    end: Date;
  };
}

export default function EventActionsModal({
  isOpen,
  onClose,
  event,
}: EventActionsModalProps) {
  const t = useTranslations("EventActionsModal");

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold text-foreground">{t("appointmentDetails")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-6 py-4">
          {/* Client Info */}
          <div className="flex items-start space-x-3">
            <div className="p-2 bg-primary-tint rounded-full">
              <User className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h3 className="font-medium text-foreground">{event.clientName}</h3>
              <p className="text-sm text-muted">{t("customer")}</p>
            </div>
          </div>

          {/* Time Info */}
          <div className="flex items-start space-x-3">
            <div className="p-2 bg-primary-tint rounded-full">
              <Clock className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h3 className="font-medium text-foreground">
                {fmtTime(event.start)}{" "}
                -{" "}
                {fmtTime(event.end)}
              </h3>
              <p className="text-sm text-muted">
                {event.start.toLocaleDateString("pt-BR", {
                  weekday: "long",
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
              </p>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col space-y-3 pt-4">
            <Button className="w-full">
              {t("reschedule")}
            </Button>
            <Button variant="outline" className="w-full">
              {t("editDetails")}
            </Button>
            <Button variant="destructive" className="w-full">
              {t("cancelAppointment")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
} 
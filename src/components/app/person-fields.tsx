import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { TextArea } from "@/components/base/textarea/textarea";
import type { Employee } from "@/db/schema";
import { employmentLabel, roleLabel } from "./page";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export function JobFields({ person, people, departments, canSetRole, today }: {
    person?: Employee; people: Employee[]; departments: { id: string; name: string }[]; canSetRole: boolean; today: string;
}) {
    return (
        <div className="grid gap-5 sm:grid-cols-2">
            <Input label="First name" name="firstName" isRequired defaultValue={person?.firstName} />
            <Input label="Last name" name="lastName" isRequired defaultValue={person?.lastName} />
            <Input label="Work email" name="email" type="email" isRequired defaultValue={person?.email} hint={person?.userId ? "They sign in with this. Changing it signs them out." : "They'll sign in with this."} />
            <Input label="Job title" name="jobTitle" isRequired defaultValue={person?.jobTitle} />
            <NativeSelect label="Department" name="departmentId" defaultValue={person?.departmentId ?? ""} options={[{ label: "None", value: "" }, ...departments.map((d) => ({ label: d.name, value: d.id }))]} />
            <NativeSelect label="Manager" name="managerId" defaultValue={person?.managerId ?? ""} hint="Approves their leave and time changes."
                options={[{ label: "None", value: "" }, ...people.filter((p) => p.id !== person?.id).map((p) => ({ label: `${p.firstName} ${p.lastName}`, value: p.id }))]} />
            <NativeSelect label="Employment type" name="employmentType" defaultValue={person?.employmentType ?? "full_time"} options={options(employmentLabel)} />
            <Input label="Start date" name="startDate" type="date" isRequired defaultValue={person?.startDate ?? today} />
            {canSetRole && <NativeSelect label="Access" name="role" defaultValue={person?.role ?? "employee"} options={options(roleLabel)} hint="HR manages people and leave. Admins can also change company settings and read the audit log." />}
        </div>
    );
}

export function DetailFields({ person }: { person: Employee }) {
    return (
        <>
            <input type="hidden" name="id" value={person.id} />
            <div className="grid gap-5 sm:grid-cols-2">
                <Input label="Phone" name="phone" type="tel" defaultValue={person.phone ?? ""} hint="Everyone at work can see this." />
                <Input label="Personal email" name="personalEmail" type="email" defaultValue={person.personalEmail ?? ""} />
                <Input label="Emergency contact" name="emergencyName" defaultValue={person.emergencyName ?? ""} />
                <Input label="Emergency phone" name="emergencyPhone" type="tel" defaultValue={person.emergencyPhone ?? ""} />
            </div>
            <TextArea label="Home address" name="address" rows={3} defaultValue={person.address ?? ""} />
        </>
    );
}

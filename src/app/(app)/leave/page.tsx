import type { Metadata } from "next";
import { and, asc, desc, eq, gte } from "drizzle-orm";
import { cancelLeave, decideLeave, requestLeave } from "@/actions/leave";
import { ActionButton, FormModal } from "@/components/app/action-form";
import { DataTable } from "@/components/app/data-table";
import { LeaveBadge, PageHeader, Person } from "@/components/app/page";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { TextArea } from "@/components/base/textarea/textarea";
import { db } from "@/db";
import { employees, leaveRequests, leaveTypes } from "@/db/schema";
import { formatRange, todayIn } from "@/lib/dates";
import { isManager } from "@/lib/permissions";
import { balances, waitingFor } from "@/lib/queries";
import { getCompany, requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Leave" };

export default async function LeavePage() {
    const viewer = await requireViewer();
    const { timezone } = await getCompany();
    const today = todayIn(timezone);
    const year = today.slice(0, 4);
    const [allowance, mine, waiting, upcoming] = await Promise.all([
        balances(viewer.id, year),
        db.select({ request: leaveRequests, type: leaveTypes.name }).from(leaveRequests).innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
            .where(eq(leaveRequests.employeeId, viewer.id)).orderBy(desc(leaveRequests.startDate)).limit(50),
        isManager(viewer) ? waitingFor(viewer) : [],
        db.select({ request: leaveRequests, person: employees }).from(leaveRequests).innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
            .where(and(eq(leaveRequests.status, "approved"), eq(employees.status, "active"), gte(leaveRequests.endDate, today))).orderBy(asc(leaveRequests.startDate)).limit(50),
    ]);
    return (
        <>
            <PageHeader title="Leave">
                <FormModal trigger="Request leave" size="md" title="Request leave" action={requestLeave} submit="Send request" description="Weekends and public holidays aren't counted.">
                    <NativeSelect label="Type" name="typeId" options={allowance.map((type) => ({ value: type.id, label: type.name }))} />
                    <div className="grid grid-cols-2 gap-4">
                        <Input label="First day" name="startDate" type="date" isRequired defaultValue={today} />
                        <Input label="Last day" name="endDate" type="date" isRequired defaultValue={today} />
                    </div>
                    <TextArea label="Reason (optional)" name="reason" rows={3} hint="Your manager and HR can read this." />
                </FormModal>
            </PageHeader>

            <dl className="grid gap-px overflow-hidden rounded-xl bg-border-secondary shadow-xs ring-1 ring-secondary sm:grid-cols-3">
                {allowance.map((type) => (
                    <div key={type.id} className="bg-primary px-5 py-4">
                        <dt className="text-sm text-tertiary">{type.name}</dt>
                        <dd className="mt-1 text-xl font-semibold text-primary">
                            {type.daysPerYear === null ? `${type.used} used` : `${Math.max(0, type.daysPerYear - type.used)} days left`}
                            {type.daysPerYear !== null && <span className="ml-2 text-sm font-normal text-tertiary">of {type.daysPerYear} in {year}</span>}
                        </dd>
                    </div>
                ))}
            </dl>

            {isManager(viewer) && (
                <DataTable title="Waiting for you" columns={["Name", "Dates", "Days", "Reason", ""]} empty="No requests to review."
                    rows={waiting.map(({ request, person, type }) => ({
                        id: request.id,
                        cells: [
                            <Person key="p" person={person} detail={type} />, formatRange(request.startDate, request.endDate), request.days, request.reason ?? "",
                            <span key="a" className="flex justify-end gap-2">
                                <FormModal trigger="Decline" color="secondary" danger title={`Decline ${person.firstName}'s leave?`} action={decideLeave} submit="Decline leave">
                                    <input type="hidden" name="id" value={request.id} /><input type="hidden" name="decision" value="declined" />
                                    <TextArea label="Note (optional)" name="note" rows={3} hint={`${person.firstName} will see this.`} />
                                </FormModal>
                                <ActionButton action={decideLeave} fields={{ id: request.id, decision: "approved" }}>Approve</ActionButton>
                            </span>,
                        ],
                    }))} />
            )}

            <DataTable title="Your requests" columns={["Type", "Dates", "Days", "Status", ""]} empty="You haven't asked for leave yet."
                rows={mine.map(({ request, type }) => ({
                    id: request.id,
                    cells: [
                        <span key="t" className="font-medium text-primary">{type}</span>, formatRange(request.startDate, request.endDate), request.days,
                        <span key="s" className="flex flex-col items-start gap-1"><LeaveBadge status={request.status} />{request.decisionNote}</span>,
                        (request.status === "pending" || (request.status === "approved" && request.startDate > today))
                            ? <ActionButton key="c" action={cancelLeave} fields={{ id: request.id }} color="tertiary" className="items-end">Cancel leave</ActionButton> : "",
                    ],
                }))} />

            <DataTable title="Who's away next" columns={["Name", "Dates"]} empty="No approved leave coming up."
                rows={upcoming.map(({ request, person }) => ({ id: request.id, cells: [<Person key="p" person={person} />, formatRange(request.startDate, request.endDate)] }))} />
        </>
    );
}

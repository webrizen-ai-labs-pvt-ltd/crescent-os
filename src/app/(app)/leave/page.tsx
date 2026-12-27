import type { Metadata } from "next";
import { and, asc, desc, eq, gte } from "drizzle-orm";
import { cancelLeave, decideLeave, requestLeave } from "@/actions/leave";
import { ActionButton, FormModal } from "@/components/app/action-form";
import { ChatModal } from "@/components/app/chat-form";
import { DataTable } from "@/components/app/data-table";
import { DayRing } from "@/components/app/logo";
import { LeaveBadge, PageHeader, Person } from "@/components/app/page";
import { TextArea } from "@/components/base/textarea/textarea";
import { db } from "@/db";
import { employees, leaveRequests, leaveTypes } from "@/db/schema";
import { formatRange, todayIn } from "@/lib/dates";
import { isManager } from "@/lib/permissions";
import { leaveQuestions } from "@/lib/questions";
import { balances, waitingFor } from "@/lib/queries";
import { getCompany, requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Leave" };

/** Each request carries its own buttons, so a very long list would make the page slow to open. */
const MANY = 50;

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
                <ChatModal trigger="Request leave" size="md" title="Request leave" action={requestLeave} submit="Send request" intro={`Hi ${viewer.firstName}. Let's get you some time off.`} questions={leaveQuestions(allowance, today)} />
            </PageHeader>

            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {allowance.map((type) => {
                    const left = type.daysPerYear === null ? null : Math.max(0, type.daysPerYear - type.used);
                    return (
                        <div key={type.id} className="flex items-center justify-between gap-4 pane p-6">
                            <div className="min-w-0">
                                <dt className="text-md font-medium text-secondary">{type.name}</dt>
                                <dd className="mt-2">
                                    <span className="text-display-md font-semibold tracking-[-0.05em] text-primary">{left ?? type.used}</span>
                                    <span className="ml-2 text-md text-secondary">{left === null ? `${type.used === 1 ? "day" : "days"} used` : `${left === 1 ? "day" : "days"} left`}</span>
                                    <span className="mt-1 block text-sm text-tertiary">{left === null ? "No limit" : `of ${type.daysPerYear} in ${year}`}</span>
                                </dd>
                            </div>
                            {left !== null && type.daysPerYear! > 0 && <DayRing done={left / type.daysPerYear!} className="size-20" />}
                        </div>
                    );
                })}
            </dl>

            {isManager(viewer) && (
                <DataTable title="Waiting for you" columns={["Name", "Dates", "Days", "Reason", ""]} empty="No requests to review."
                    description={waiting.length > MANY ? `The first ${MANY} of ${waiting.length}, soonest first.` : undefined}
                    rows={waiting.slice(0, MANY).map(({ request, person, type }) => ({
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

            <div className="grid items-start gap-7 xl:grid-cols-[1.6fr_1fr] [&>*]:min-w-0">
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
            </div>
        </>
    );
}

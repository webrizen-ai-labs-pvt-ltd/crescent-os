import { connection } from "next/server";
import { Button } from "@/components/base/buttons/button";

/** The AGPL asks whoever runs a modified version to offer its source to the people using it. */
export async function SourceLink() {
    await connection();
    const url = process.env.SOURCE_URL;
    return url && /^https?:\/\//.test(url) ? <Button href={url} target="_blank" rel="noopener" size="sm" color="link-gray" className="self-start">Source code (AGPL-3.0)</Button> : null;
}

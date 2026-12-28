import Batch from '@aws-sdk/client-batch';

/**
 * @class Meta
 *
 * @prop {String} job_id - Batch Job ID
 * @prop {String} loglink - CloudWatch Log ID
 */
export default class Meta {
    /**
     * @constructor
     */
    constructor() {
        this.job_id = process.env.AWS_BATCH_JOB_ID;
        this.loglink = false;
    }

    /**
     * Populate the Meta instance state from AWS APIs
     */
    async load() {
        if (!this.job_id) {
            console.error('ok - skipping meta#load due to non-aws environment');
            return;
        }

        let first = true;
        let jobs;

        const batch = new Batch.BatchClient({ region: process.env.AWS_DEFAULT_REGION });

        do {
            if (!first) await this.sleep(5000);

            jobs = await batch.send(new Batch.DescribeJobsCommand({
                jobs: [process.env.AWS_BATCH_JOB_ID]
            }));

            first = false;
        } while (!jobs?.jobs?.[0]?.container?.logStreamName);

        this.loglink = jobs.jobs[0].container.logStreamName;
    }

    /**
     * Sleep for n milliseconds
     *
     * @param {Number} ms Milliseconds to sleep
     */
    async sleep(ms) {
        return new Promise((resolve) => {
            setTimeout(resolve, ms);
        });
    }
}

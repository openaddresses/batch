import readline from 'node:readline/promises';

if (!process.env.AWS_DEFAULT_REGION) {
    process.env.AWS_DEFAULT_REGION = 'us-east-1';
}

import SM from '@aws-sdk/client-secrets-manager';

async function secret(secretName) {
    const client = new SM.SecretsManagerClient({
        region: process.env.AWS_DEFAULT_REGION
    });

    const data = await client.send(new SM.GetSecretValueCommand({
        SecretId: secretName
    }));

    return data.SecretString;
}

/**
 * Ask a question on the terminal, re-asking until a listed choice is picked
 * for list prompts & falling back to the default on an empty text answer
 */
async function ask(rl, prompt) {
    if (prompt.type !== 'list') {
        const suffix = prompt.default ? ` (${prompt.default})` : '';
        const answer = (await rl.question(`${prompt.message}${suffix}: `)).trim();
        return answer || prompt.default || '';
    }

    console.error(`${prompt.message}:`);
    prompt.choices.forEach((choice, i) => console.error(`  ${i + 1}) ${choice}`));

    for (;;) {
        const answer = (await rl.question('> ')).trim();
        const choice = prompt.choices[Number(answer) - 1] || prompt.choices.find((c) => c === answer);
        if (choice) return choice;
    }
}

async function interactive(additional = []) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stderr });

    const p = {};
    try {
        for (const prompt of [{
            type: 'list',
            name: 'StackName',
            message: 'Which stack to run off',
            choices: [
                'local',
                'batch-prod'
            ]
        }].concat(additional)) {
            p[prompt.name] = await ask(rl, prompt);
        }
    } finally {
        rl.close();
    }

    p.Bucket = 'v2.openaddresses.io';

    if (p.StackName === 'local') {
        p.SharedSecret = '123';
        p.OA_API = 'http://localhost:5000';
    } else {
        p.SharedSecret = await secret('batch-prod/api/signing-secret');
        p.OA_API = 'https://batch.openaddresses.io';
    }

    Object.assign(process.env, p);
}

export {
    interactive,
    secret
};

import cf from '@openaddresses/cloudfriend';

export default {
    AWSTemplateFormatVersion: '2010-09-09',
    Description: 'OpenAddresses Batch T3 Compute Environment',
    Resources: {
        BatchT3ComputeEnvironment: {
            Type: 'AWS::Batch::ComputeEnvironment',
            Properties: {
                Type: 'MANAGED',
                ServiceRole: cf.getAtt('BatchServiceRole', 'Arn'),
                ComputeResources: {
                    ImageId: 'ami-074bb5e3c681b0735',
                    MaxvCpus: 200,
                    MinvCpus: 0,
                    SecurityGroupIds: [cf.ref('BatchSecurityGroup')],
                    LaunchTemplate: {
                        LaunchTemplateId: cf.ref('BatchT3LaunchTemplate'),
                        Version: cf.getAtt('BatchT3LaunchTemplate', 'LatestVersionNumber')
                    },
                    Subnets: [
                        'subnet-de35c1f5',
                        'subnet-e67dc7ea',
                        'subnet-38b72502',
                        'subnet-76ae3713',
                        'subnet-35d87242',
                        'subnet-b978ade0'
                    ],
                    Type: 'SPOT',
                    BidPercentage: 100,
                    SpotIamFleetRole: cf.getAtt('BatchSpotFleetRole', 'Arn'),
                    InstanceRole: cf.getAtt('BatchInstanceProfile', 'Arn'),
                    InstanceTypes: ['c6a.large'],
                    AllocationStrategy: 'SPOT_CAPACITY_OPTIMIZED'
                },
                State: 'ENABLED'
            }
        },
        BatchMegaComputeEnvironment: {
            Type: 'AWS::Batch::ComputeEnvironment',
            Properties: {
                Type: 'MANAGED',
                ServiceRole: cf.getAtt('BatchServiceRole', 'Arn'),
                ComputeResources: {
                    ImageId: 'ami-074bb5e3c681b0735',
                    // 64 so the two r6a.4xlarge fabric jobs (addresses and
                    // parcels, 16 vCPUs each) can run alongside the collect
                    // job and the other fabric jobs (r6a.2xlarge, 8 vCPUs
                    // each) instead of serializing them.
                    MaxvCpus: 64,
                    // DesiredvCpus is deliberately not set: Batch manages it
                    // (it is the number of vCPUs currently in use). A stack
                    // update that sends DesiredvCpus: 0 to an environment with
                    // jobs running is rejected with "Manually scaling down
                    // compute environment is not supported", and the rollback
                    // fails the same way, leaving the stack in
                    // UPDATE_ROLLBACK_FAILED (2026-10-19).
                    MinvCpus: 0,
                    SecurityGroupIds: [cf.ref('BatchSecurityGroup')],
                    LaunchTemplate: {
                        LaunchTemplateId: cf.ref('BatchMegaLaunchTemplate'),
                        Version: cf.getAtt('BatchMegaLaunchTemplate', 'LatestVersionNumber')
                    },
                    Subnets:  [
                        'subnet-de35c1f5',
                        'subnet-e67dc7ea',
                        'subnet-38b72502',
                        'subnet-76ae3713',
                        'subnet-35d87242',
                        'subnet-b978ade0'
                    ],
                    // On-demand: collect/fabric jobs run for 8-30+ hours with
                    // no checkpointing, so a spot reclaim mid-run threw away
                    // the whole attempt - 3 of the last 4 then-weekly mega-queue
                    // runs never completed at all. These jobs run rarely, so
                    // on-demand's cost over spot is trivial next to that.
                    Type: 'EC2',
                    AllocationStrategy: 'BEST_FIT_PROGRESSIVE',
                    InstanceRole : cf.getAtt('BatchInstanceProfile', 'Arn'),
                    // r6a.4xlarge (16 vCPU / 128GB) added for the addresses and
                    // parcels fabric jobs specifically - see api/lib/batch.ts's
                    // fabric submission, which requests 110GB for those two
                    // alone. Batch places each job on whichever allowed type
                    // fits its requested resources, so the other (lighter)
                    // fabric jobs still land on r6a.2xlarge.
                    InstanceTypes : ['r6a.2xlarge', 'r6a.4xlarge']
                },
                State: 'ENABLED'
            }
        },
        BatchLargeComputeEnvironment: {
            Type: 'AWS::Batch::ComputeEnvironment',
            Properties: {
                Type: 'MANAGED',
                ServiceRole: cf.getAtt('BatchServiceRole', 'Arn'),
                ComputeResources: {
                    ImageId: 'ami-074bb5e3c681b0735',
                    MaxvCpus: 16,
                    // No DesiredvCpus, for the same reason as the mega environment
                    MinvCpus: 0,
                    SecurityGroupIds: [cf.ref('BatchSecurityGroup')],
                    LaunchTemplate: {
                        LaunchTemplateId: cf.ref('BatchLargeLaunchTemplate'),
                        Version: cf.getAtt('BatchLargeLaunchTemplate', 'LatestVersionNumber')
                    },
                    Subnets:  [
                        'subnet-de35c1f5',
                        'subnet-e67dc7ea',
                        'subnet-38b72502',
                        'subnet-76ae3713',
                        'subnet-35d87242',
                        'subnet-b978ade0'
                    ],
                    Type: 'SPOT',
                    BidPercentage: 100,
                    SpotIamFleetRole: cf.getAtt('BatchSpotFleetRole', 'Arn'),
                    AllocationStrategy: 'SPOT_CAPACITY_OPTIMIZED',
                    InstanceRole : cf.getAtt('BatchInstanceProfile', 'Arn'),
                    InstanceTypes : ['m5.large', 'c5.large']
                },
                State: 'ENABLED'
            }
        },
        BatchInstanceRole: {
            Type: 'AWS::IAM::Role',
            Properties: {
                AssumeRolePolicyDocument: {
                    Version: '2012-10-17',
                    Statement: [{
                        Effect: 'Allow',
                        Principal: {
                            Service: 'ec2.amazonaws.com'
                        },
                        Action: 'sts:AssumeRole'
                    }]
                },
                ManagedPolicyArns: ['arn:aws:iam::aws:policy/service-role/AmazonEC2ContainerServiceforEC2Role'],
                Path: '/'
            }
        },
        BatchInstanceProfile: {
            Type: 'AWS::IAM::InstanceProfile',
            Properties: {
                Roles: [cf.ref('BatchInstanceRole')],
                Path: '/'
            }
        },
        BatchT3LaunchTemplate: {
            Type: 'AWS::EC2::LaunchTemplate',
            Properties: {
                LaunchTemplateData: {
                    // Most single-source jobs need well under 1GB (see #613/#615
                    // discussion) - this is modest headroom over the AMI's bare
                    // ~30GB default, not sized for outliers. Sources that need
                    // more should be tagged conform.size:"large" and routed to
                    // the `large` queue (#615) instead of bumping this for everyone.
                    BlockDeviceMappings: [{
                        DeviceName: '/dev/xvda',
                        Ebs: {
                            Encrypted: true,
                            VolumeSize: 40,
                            VolumeType: 'gp3'
                        }
                    }],
                    // Grow the root partition and filesystem to use the full EBS volume.
                    // Without this, the OS boots with the AMI's default ~30 GB partition layout
                    // even though the underlying volume is larger.
                    UserData: cf.base64([
                        'MIME-Version: 1.0\n',
                        'Content-Type: multipart/mixed; boundary="==BOUNDARY=="\n',
                        '\n',
                        '--==BOUNDARY==\n',
                        'Content-Type: text/x-shellscript; charset="us-ascii"\n',
                        '\n',
                        '#!/bin/bash\n',
                        'growpart /dev/xvda 1\n',
                        'xfs_growfs /\n',
                        '\n',
                        '--==BOUNDARY==--'
                    ].join(''))
                }
            }
        },
        BatchLargeLaunchTemplate: {
            Type: 'AWS::EC2::LaunchTemplate',
            Properties: {
                LaunchTemplateData: {
                    BlockDeviceMappings: [{
                        DeviceName: '/dev/xvda',
                        Ebs: {
                            Encrypted: true,
                            VolumeSize: 250,
                            VolumeType: 'gp3'
                        }
                    }],
                    // Grow the root partition and filesystem to use the full EBS volume.
                    // Without this, the OS boots with the AMI's default ~30 GB partition layout
                    // even though the underlying volume is larger.
                    UserData: cf.base64([
                        'MIME-Version: 1.0\n',
                        'Content-Type: multipart/mixed; boundary="==BOUNDARY=="\n',
                        '\n',
                        '--==BOUNDARY==\n',
                        'Content-Type: text/x-shellscript; charset="us-ascii"\n',
                        '\n',
                        '#!/bin/bash\n',
                        'growpart /dev/xvda 1\n',
                        'xfs_growfs /\n',
                        '\n',
                        '--==BOUNDARY==--'
                    ].join(''))
                }
            }
        },
        BatchMegaLaunchTemplate: {
            Type: 'AWS::EC2::LaunchTemplate',
            Properties: {
                LaunchTemplateData: {
                    BlockDeviceMappings: [{
                        DeviceName: '/dev/xvda',
                        Ebs: {
                            Encrypted: true,
                            VolumeSize: 2000,
                            VolumeType: 'gp3'
                        }
                    }],
                    // Grow the root partition and filesystem to use the full EBS volume.
                    // Without this, the OS boots with the AMI's default ~30 GB partition layout
                    // even though the underlying volume is larger.
                    UserData: cf.base64([
                        'MIME-Version: 1.0\n',
                        'Content-Type: multipart/mixed; boundary="==BOUNDARY=="\n',
                        '\n',
                        '--==BOUNDARY==\n',
                        'Content-Type: text/x-shellscript; charset="us-ascii"\n',
                        '\n',
                        '#!/bin/bash\n',
                        'growpart /dev/xvda 1\n',
                        'xfs_growfs /\n',
                        '\n',
                        '--==BOUNDARY==--'
                    ].join(''))
                }
            }
        },
        BatchSecurityGroup: {
            Type: 'AWS::EC2::SecurityGroup',
            Properties: {
                VpcId: 'vpc-3f2aa15a',
                GroupDescription: 'Batch Security Group',
                SecurityGroupIngress: []
            }
        },
        BatchSpotFleetRole: {
            Type: 'AWS::IAM::Role',
            Properties: {
                AssumeRolePolicyDocument: {
                    Version: '2012-10-17',
                    Statement: [{
                        Effect: 'Allow',
                        Principal: {
                            Service: 'spotfleet.amazonaws.com'
                        },
                        Action: 'sts:AssumeRole'
                    }]
                },
                ManagedPolicyArns: ['arn:aws:iam::aws:policy/service-role/AmazonEC2SpotFleetTaggingRole'],
                Path: '/'
            }
        },
        BatchServiceRole: {
            Type: 'AWS::IAM::Role',
            Properties: {
                AssumeRolePolicyDocument: {
                    Version: '2012-10-17',
                    Statement: [{
                        Effect: 'Allow',
                        Principal: {
                            Service: 'batch.amazonaws.com'
                        },
                        Action: 'sts:AssumeRole'
                    }]
                },
                ManagedPolicyArns: ['arn:aws:iam::aws:policy/service-role/AWSBatchServiceRole'],
                Path: '/service-role/'
            }
        },
        BatchJobQueue: {
            Type: 'AWS::Batch::JobQueue',
            Properties: {
                ComputeEnvironmentOrder: [{
                    Order: 1,
                    ComputeEnvironment: cf.ref('BatchT3ComputeEnvironment')
                }],
                State: 'ENABLED',
                Priority: 1,
                JobQueueName: 't3'
            }
        },
        BatchMegaJobQueue: {
            Type: 'AWS::Batch::JobQueue',
            Properties: {
                ComputeEnvironmentOrder: [{
                    Order: 1,
                    ComputeEnvironment: cf.ref('BatchMegaComputeEnvironment')
                }],
                State: 'ENABLED',
                Priority: 1,
                JobQueueName: 'mega'
            }
        },
        BatchPriorityJobQueue: {
            Type: 'AWS::Batch::JobQueue',
            Properties: {
                ComputeEnvironmentOrder: [{
                    Order: 1,
                    ComputeEnvironment: cf.ref('BatchT3ComputeEnvironment')
                }],
                State: 'ENABLED',
                Priority: 2,
                JobQueueName: 't3-priority'
            }
        },
        BatchLargeJobQueue: {
            Type: 'AWS::Batch::JobQueue',
            Properties: {
                ComputeEnvironmentOrder: [{
                    Order: 1,
                    ComputeEnvironment: cf.ref('BatchLargeComputeEnvironment')
                }],
                State: 'ENABLED',
                Priority: 1,
                JobQueueName: 'large'
            }
        }
    },
    Outputs: {
        T3PriorityQueue: {
            Description: 'T3 Priority Queue',
            Value: cf.ref('BatchPriorityJobQueue'),
            Export: {
                Name: 't3-priority-queue'
            }
        },
        T3Queue: {
            Description: 'T3 Priority Queue',
            Value: cf.ref('BatchJobQueue'),
            Export: {
                Name: 't3-queue'
            }
        },
        MegaQueue: {
            Description: 'Mega Queue',
            Value: cf.ref('BatchMegaJobQueue'),
            Export: {
                Name: 'mega-queue'
            }
        },
        LargeQueue: {
            Description: 'Large Queue',
            Value: cf.ref('BatchLargeJobQueue'),
            Export: {
                Name: 'large-queue'
            }
        }
    }
};

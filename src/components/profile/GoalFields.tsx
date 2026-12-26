import { Select } from "../ui/Select";
import { Textarea } from "../ui/Textarea";
import {
    dayOptions,
    experienceOptions,
    focusOptions,
    goalOptions,
    learningOptions,
    sessionOption,
    type GoalFormValues,
} from "../../lib/goals";

// Keep a saved value visible even when it is not one of the preset choices
// (for example study days set through the API).
function withSavedOption(
    options: { value: string; label: string }[],
    value: string,
    label: string,
) {
    if (options.some((option) => option.value === value)) return options;
    return [...options, { value, label }];
}

export function GoalFields({
    values,
    onChange,
}: {
    values: GoalFormValues;
    onChange: (field: keyof GoalFormValues, value: string) => void;
}) {
    return (
        <>
            <Select
                id="targetRole"
                label="What are you preparing for?"
                options={goalOptions}
                value={values.targetRole}
                onChange={(e) => onChange("targetRole", e.target.value)}
            />
            <Select
                id="codingLevel"
                label="Coding level"
                options={experienceOptions}
                value={values.codingLevel}
                onChange={(e) => onChange("codingLevel", e.target.value)}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Select
                    id="studyDays"
                    label="Days per week"
                    options={withSavedOption(
                        dayOptions,
                        values.studyDays,
                        `${values.studyDays} days/week`,
                    )}
                    value={values.studyDays}
                    onChange={(e) => onChange("studyDays", e.target.value)}
                />
                <Select
                    id="hoursPerDay"
                    label="Hours per day"
                    options={withSavedOption(
                        sessionOption,
                        values.hoursPerDay,
                        `${values.hoursPerDay} hours/day`,
                    )}
                    value={values.hoursPerDay}
                    onChange={(e) => onChange("hoursPerDay", e.target.value)}
                />
            </div>
            <Select
                id="focusArea"
                label="Focus area"
                options={focusOptions}
                value={values.focusArea}
                onChange={(e) => onChange("focusArea", e.target.value)}
            />
            <Select
                id="learningStyle"
                label="Learning style"
                options={learningOptions}
                value={values.learningStyle}
                onChange={(e) => onChange("learningStyle", e.target.value)}
            />
            <Textarea
                id="weakTopics"
                label="Weak topics"
                value={values.weakTopics}
                onChange={(e) => onChange("weakTopics", e.target.value)}
                placeholder="Describe your weak topics"
                rows={3}
            />
        </>
    );
}
